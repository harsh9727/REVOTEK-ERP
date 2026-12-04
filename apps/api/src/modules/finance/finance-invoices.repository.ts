import PDFDocument from 'pdfkit';
import { and, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateSalesInvoiceInput,
  FinanceListQuery,
  SalesInvoiceSummaryItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  commercialDocumentItems,
  commercialDocuments,
  customerPayments,
  customers,
  financeApprovalRequests,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { ensureFinanceSeedDefaults } from './finance-seed.helper.js';
import {
  fromPaise,
  generateNextFinanceSequenceNumber,
  getFinancialYearForDate,
  round2,
  splitGstAmount,
  toPaise,
} from './finance.utils.js';

export function computeSalesInvoiceTotals(
  items: CreateSalesInvoiceInput['items'],
  isInterstate: boolean,
  roundingPolicy: 'half_up' | 'nearest_rupee' | 'none',
) {
  let subtotalPaise = 0;
  let discountTotalPaise = 0;
  let cgstTotalPaise = 0;
  let sgstTotalPaise = 0;
  let igstTotalPaise = 0;

  const computedItems = items.map((item) => {
    const lineGrossPaise = Math.round(toPaise(item.unitPrice) * Number(item.quantity));
    const lineDiscountPaise = Math.round(lineGrossPaise * (Number(item.discountPercent ?? 0) / 100));
    const lineTaxablePaise = Math.max(0, lineGrossPaise - lineDiscountPaise);
    const gst = splitGstAmount(fromPaise(lineTaxablePaise), item.taxRatePercent ?? 18, isInterstate);
    const cgstP = toPaise(gst.cgstAmount);
    const sgstP = toPaise(gst.sgstAmount);
    const igstP = toPaise(gst.igstAmount);
    const lineTaxPaise = cgstP + sgstP + igstP;
    const lineTotalPaise = lineTaxablePaise + lineTaxPaise;

    subtotalPaise += lineTaxablePaise;
    discountTotalPaise += lineDiscountPaise;
    cgstTotalPaise += cgstP;
    sgstTotalPaise += sgstP;
    igstTotalPaise += igstP;

    return {
      description: item.description,
      hsnSacCode: item.hsnSacCode?.trim() || null,
      unitCode: item.unitCode || 'NOS',
      quantity: Number(item.quantity).toFixed(2),
      unitPrice: Number(item.unitPrice).toFixed(2),
      discountPercent: Number(item.discountPercent ?? 0).toFixed(2),
      discountAmount: fromPaise(lineDiscountPaise).toFixed(2),
      taxableAmount: fromPaise(lineTaxablePaise).toFixed(2),
      taxRatePercent: Number(item.taxRatePercent ?? 18).toFixed(2),
      cgstAmount: fromPaise(cgstP).toFixed(2),
      sgstAmount: fromPaise(sgstP).toFixed(2),
      igstAmount: fromPaise(igstP).toFixed(2),
      lineSubtotal: fromPaise(lineTaxablePaise).toFixed(2),
      lineTax: fromPaise(lineTaxPaise).toFixed(2),
      lineTotal: fromPaise(lineTotalPaise).toFixed(2),
    };
  });

  const taxTotalPaise = cgstTotalPaise + sgstTotalPaise + igstTotalPaise;
  const rawTotalPaise = subtotalPaise + taxTotalPaise;
  let roundOffPaise = 0;
  let grandTotalPaise = rawTotalPaise;
  if (roundingPolicy === 'nearest_rupee') {
    grandTotalPaise = Math.round(rawTotalPaise / 100) * 100;
    roundOffPaise = grandTotalPaise - rawTotalPaise;
  }

  return {
    computedItems,
    subtotalAmount: fromPaise(subtotalPaise).toFixed(2),
    discountAmount: fromPaise(discountTotalPaise).toFixed(2),
    cgstAmount: fromPaise(cgstTotalPaise).toFixed(2),
    sgstAmount: fromPaise(sgstTotalPaise).toFixed(2),
    igstAmount: fromPaise(igstTotalPaise).toFixed(2),
    taxAmount: fromPaise(taxTotalPaise).toFixed(2),
    roundOffAmount: fromPaise(roundOffPaise).toFixed(2),
    totalAmount: fromPaise(grandTotalPaise).toFixed(2),
  };
}

export const financeInvoicesRepository = {
  async listSalesInvoices(
    query: FinanceListQuery,
  ): Promise<{ items: SalesInvoiceSummaryItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [
      isNull(commercialDocuments.deletedAt),
      eq(commercialDocuments.documentType, 'invoice'),
    ];
    if (query.status && query.status !== 'all') {
      if (query.status === 'overdue') {
        const todayStr = new Date().toISOString().slice(0, 10);
        conds.push(sql`${commercialDocuments.status} IN ('approved', 'issued', 'sent', 'viewed', 'partially_paid')`);
        conds.push(sql`COALESCE(${commercialDocuments.dueDate}, ${commercialDocuments.issueDate}) < ${todayStr}`);
      } else {
        conds.push(sql`${commercialDocuments.status}::text = ${query.status}`);
      }
    }
    if (query.customerId) conds.push(eq(commercialDocuments.customerId, query.customerId));
    if (query.fromDate) conds.push(gte(commercialDocuments.issueDate, query.fromDate));
    if (query.toDate) conds.push(lte(commercialDocuments.issueDate, query.toDate));
    if (query.minAmount !== undefined) {
      conds.push(gte(commercialDocuments.totalAmount, query.minAmount.toFixed(2)));
    }
    if (query.maxAmount !== undefined) {
      conds.push(lte(commercialDocuments.totalAmount, query.maxAmount.toFixed(2)));
    }
    if (query.search) {
      const term = `%${query.search}%`;
      conds.push(
        or(
          ilike(commercialDocuments.documentNumber, term),
          ilike(commercialDocuments.subject, term),
          ilike(customers.companyName, term),
        )!,
      );
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(whereClause);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const rows = await db
      .select({
        id: commercialDocuments.id,
        documentNumber: commercialDocuments.documentNumber,
        invoiceType: commercialDocuments.invoiceType,
        financialYear: commercialDocuments.financialYear,
        customerId: commercialDocuments.customerId,
        customerName: customers.companyName,
        issueDate: commercialDocuments.issueDate,
        dueDate: commercialDocuments.dueDate,
        subtotalAmount: commercialDocuments.subtotalAmount,
        cgstAmount: commercialDocuments.cgstAmount,
        sgstAmount: commercialDocuments.sgstAmount,
        igstAmount: commercialDocuments.igstAmount,
        taxAmount: commercialDocuments.taxAmount,
        totalAmount: commercialDocuments.totalAmount,
        paidAmount: commercialDocuments.paidAmount,
        status: commercialDocuments.status,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(whereClause)
      .orderBy(desc(commercialDocuments.issueDate), desc(commercialDocuments.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const todayStr = new Date().toISOString().slice(0, 10);
    return {
      totalItems: countRow?.count ?? 0,
      items: rows.map((r) => {
        const due = Math.max(0, round2(Number(r.totalAmount) - Number(r.paidAmount)));
        const effectiveDue = r.dueDate ?? r.issueDate;
        const isOverdue =
          due > 0 &&
          effectiveDue < todayStr &&
          ['approved', 'issued', 'sent', 'viewed', 'partially_paid'].includes(r.status);
        return {
          ...r,
          invoiceType: r.invoiceType ?? 'service',
          balanceDue: due,
          status: isOverdue ? 'overdue' : r.status,
        };
      }),
    };
  },

  async getSalesInvoiceDetail(id: string) {
    const db = getDb();
    const [doc] = await db
      .select({
        doc: commercialDocuments,
        customerName: customers.companyName,
        customerEmail: customers.email,
        customerPhone: customers.primaryPhone,
        customerGstinDefault: customers.gstin,
        customerAddressDefault: customers.billingAddress,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(
        and(
          eq(commercialDocuments.id, id),
          eq(commercialDocuments.documentType, 'invoice'),
          isNull(commercialDocuments.deletedAt),
        ),
      )
      .limit(1);
    if (!doc) throw new NotFoundError('Sales invoice not found');

    const lineItems = await db
      .select()
      .from(commercialDocumentItems)
      .where(eq(commercialDocumentItems.documentId, id));

    const payments = await db
      .select({
        id: customerPayments.id,
        receiptNumber: customerPayments.receiptNumber,
        paymentDate: customerPayments.paymentDate,
        amount: customerPayments.amount,
        paymentMode: customerPayments.paymentMode,
        referenceNo: customerPayments.referenceNo,
        status: customerPayments.status,
      })
      .from(customerPayments)
      .where(eq(customerPayments.invoiceDocumentId, id))
      .orderBy(desc(customerPayments.paymentDate));

    return {
      ...doc.doc,
      customerName: doc.customerName,
      customerEmail: doc.customerEmail,
      customerPhone: doc.customerPhone,
      customerGstin: doc.doc.customerGstin || doc.customerGstinDefault || null,
      billingAddress: doc.doc.billingAddress || doc.customerAddressDefault || null,
      balanceDue: Math.max(0, round2(Number(doc.doc.totalAmount) - Number(doc.doc.paidAmount))),
      items: lineItems,
      payments,
    };
  },

  async createSalesInvoice(input: CreateSalesInvoiceInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, input.customerId), isNull(customers.deletedAt)))
        .limit(1);
      if (!cust) throw new NotFoundError('Customer not found');

      const fy = getFinancialYearForDate(input.issueDate, settings.financialYearStartMonth);
      const fyShort = fy.replace('FY', '');
      const documentNumber = await generateNextFinanceSequenceNumber(
        tx,
        'commercial_documents',
        'document_number',
        `${settings.invoicePrefix}${fyShort}-`,
        73014,
      );

      const totals = computeSalesInvoiceTotals(
        input.items,
        input.isInterstate,
        settings.roundingPolicy,
      );

      const dueDate =
        input.dueDate ||
        new Date(
          new Date(`${input.issueDate}T00:00:00Z`).getTime() +
            settings.defaultCreditPeriodDays * 86400000,
        )
          .toISOString()
          .slice(0, 10);

      const initialStatus = settings.requireApprovalForInvoices ? 'pending_approval' : 'draft';

      const [created] = await tx
        .insert(commercialDocuments)
        .values({
          documentNumber,
          documentType: 'invoice',
          invoiceType: input.invoiceType,
          financialYear: fy,
          customerId: cust.id,
          siteId: input.siteId || null,
          amcContractId: input.amcContractId || null,
          projectCode: input.projectCode?.trim() || null,
          issueDate: input.issueDate,
          dueDate,
          subject: input.subject,
          placeOfSupply: input.placeOfSupply?.trim() || settings.companyStateName,
          isInterstate: input.isInterstate,
          customerGstin: cust.gstin || null,
          billingAddress: cust.billingAddress || null,
          status: initialStatus,
          subtotalAmount: totals.subtotalAmount,
          discountAmount: totals.discountAmount,
          cgstAmount: totals.cgstAmount,
          sgstAmount: totals.sgstAmount,
          igstAmount: totals.igstAmount,
          taxAmount: totals.taxAmount,
          roundOffAmount: totals.roundOffAmount,
          totalAmount: totals.totalAmount,
          paidAmount: '0.00',
          paymentTerms: input.paymentTerms?.trim() || settings.defaultPaymentTerms,
          termsAndConditions: input.termsAndConditions?.trim() || settings.defaultInvoiceTerms,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!created) throw new BadRequestError('Failed to create sales invoice');

      await tx.insert(commercialDocumentItems).values(
        totals.computedItems.map((line) => ({
          documentId: created.id,
          ...line,
        })),
      );

      if (settings.requireApprovalForInvoices) {
        await tx.insert(financeApprovalRequests).values({
          entityType: 'sales_invoice',
          entityId: created.id,
          referenceNumber: created.documentNumber,
          stageLevel: 1,
          approverRoleCode:
            Number(totals.totalAmount) >= settings.level1ApprovalLimit
              ? 'finance_manager'
              : 'accountant',
          amount: totals.totalAmount,
          decision: 'pending',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return created;
    });
  },

  async reviseSalesInvoice(
    originalId: string,
    input: CreateSalesInvoiceInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const settings = await ensureFinanceSeedDefaults();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(commercialDocuments)
        .where(
          and(
            eq(commercialDocuments.id, originalId),
            eq(commercialDocuments.documentType, 'invoice'),
            isNull(commercialDocuments.deletedAt),
          ),
        )
        .for('update')
        .limit(1);
      if (!existing) throw new NotFoundError('Original sales invoice not found');
      if (['paid', 'cancelled', 'revised'].includes(existing.status)) {
        throw new ConflictError(`Cannot revise an invoice in '${existing.status}' status`);
      }
      if (Number(existing.paidAmount) > 0) {
        throw new ConflictError(
          'Cannot revise an invoice with recorded payments. Issue a Credit/Debit Note instead.',
        );
      }

      await tx
        .update(commercialDocuments)
        .set({ status: 'revised', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(commercialDocuments.id, originalId));

      const [cust] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .limit(1);
      if (!cust) throw new NotFoundError('Customer not found');

      const fy = getFinancialYearForDate(input.issueDate, settings.financialYearStartMonth);
      const fyShort = fy.replace('FY', '');
      const documentNumber = await generateNextFinanceSequenceNumber(
        tx,
        'commercial_documents',
        'document_number',
        `${settings.invoicePrefix}${fyShort}-`,
        73014,
      );
      const totals = computeSalesInvoiceTotals(
        input.items,
        input.isInterstate,
        settings.roundingPolicy,
      );

      const [revised] = await tx
        .insert(commercialDocuments)
        .values({
          documentNumber,
          documentType: 'invoice',
          invoiceType: input.invoiceType,
          financialYear: fy,
          customerId: cust.id,
          siteId: input.siteId || null,
          amcContractId: input.amcContractId || null,
          projectCode: input.projectCode?.trim() || null,
          revisionOfDocumentId: existing.id,
          issueDate: input.issueDate,
          dueDate: input.dueDate || existing.dueDate,
          subject: input.subject,
          placeOfSupply: input.placeOfSupply?.trim() || existing.placeOfSupply,
          isInterstate: input.isInterstate,
          customerGstin: cust.gstin || null,
          billingAddress: cust.billingAddress || null,
          status: 'draft',
          subtotalAmount: totals.subtotalAmount,
          discountAmount: totals.discountAmount,
          cgstAmount: totals.cgstAmount,
          sgstAmount: totals.sgstAmount,
          igstAmount: totals.igstAmount,
          taxAmount: totals.taxAmount,
          roundOffAmount: totals.roundOffAmount,
          totalAmount: totals.totalAmount,
          paidAmount: '0.00',
          paymentTerms: input.paymentTerms?.trim() || existing.paymentTerms,
          termsAndConditions: input.termsAndConditions?.trim() || existing.termsAndConditions,
          notes: input.notes?.trim() || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!revised) throw new BadRequestError('Failed to create invoice revision');

      await tx.insert(commercialDocumentItems).values(
        totals.computedItems.map((line) => ({
          documentId: revised.id,
          ...line,
        })),
      );

      return revised;
    });
  },

  async transitionSalesInvoice(
    id: string,
    targetStatus: 'approved' | 'issued' | 'sent',
    actorUserId: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(commercialDocuments)
        .where(
          and(
            eq(commercialDocuments.id, id),
            eq(commercialDocuments.documentType, 'invoice'),
            isNull(commercialDocuments.deletedAt),
          ),
        )
        .for('update')
        .limit(1);
      if (!existing) throw new NotFoundError('Sales invoice not found');
      if (['cancelled', 'revised', 'paid'].includes(existing.status)) {
        throw new ConflictError(`Invoice in status '${existing.status}' cannot transition to '${targetStatus}'`);
      }
      if (
        targetStatus === 'approved' &&
        !settings.allowSelfApproval &&
        existing.createdBy &&
        existing.createdBy === actorUserId
      ) {
        throw new ForbiddenError('Self-approval of sales invoices is disabled in Finance Settings.');
      }

      const [updated] = await tx
        .update(commercialDocuments)
        .set({
          status: targetStatus,
          ...(targetStatus === 'approved' || targetStatus === 'issued'
            ? { approvedByUserId: actorUserId, approvedAt: new Date() }
            : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(commercialDocuments.id, id))
        .returning();

      if (targetStatus === 'approved') {
        await tx
          .update(financeApprovalRequests)
          .set({
            decision: 'approved',
            decidedBy: actorUserId,
            decidedAt: new Date(),
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(financeApprovalRequests.entityType, 'sales_invoice'),
              eq(financeApprovalRequests.entityId, id),
              eq(financeApprovalRequests.decision, 'pending'),
            ),
          );
      }

      return updated;
    });
  },

  async cancelSalesInvoice(id: string, reason: string, actorUserId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestError('Cancellation reason is required (min 3 characters)');
    }
    const db = getDb();
    const [existing] = await db
      .select()
      .from(commercialDocuments)
      .where(
        and(
          eq(commercialDocuments.id, id),
          eq(commercialDocuments.documentType, 'invoice'),
          isNull(commercialDocuments.deletedAt),
        ),
      )
      .limit(1);
    if (!existing) throw new NotFoundError('Sales invoice not found');
    if (Number(existing.paidAmount) > 0) {
      throw new ConflictError(
        'Cannot cancel a sales invoice with recorded payments. Reverse payments or issue a Credit Note first.',
      );
    }
    const [updated] = await db
      .update(commercialDocuments)
      .set({
        status: 'cancelled',
        cancellationReason: reason.trim(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(commercialDocuments.id, id))
      .returning();
    return updated;
  },

  async sendInvoiceEmail(id: string, toEmail?: string) {
    const detail = await this.getSalesInvoiceDetail(id);
    const recipient = (toEmail || detail.customerEmail || '').trim();
    if (!recipient) {
      return {
        emailSent: false,
        emailWarning: 'No customer email address configured on this customer record.',
        recipient: null,
      };
    }
    if (!isSmtpConfigured()) {
      return {
        emailSent: false,
        emailWarning: 'SMTP mail server is not configured in environment settings.',
        recipient,
      };
    }

    const summaryText = `Dear ${detail.customerName},\n\nPlease find invoice details for ${detail.documentNumber}:\nIssue Date: ${detail.issueDate}\nDue Date: ${detail.dueDate ?? detail.issueDate}\nTotal Amount: INR ${detail.totalAmount}\nBalance Due: INR ${detail.balanceDue.toFixed(2)}\n\nRegards,\nRevotek Elevators`;
    await sendMailMessage({
      to: recipient,
      subject: `Tax Invoice ${detail.documentNumber} — Revotek Elevators`,
      text: summaryText,
      html: `<p>${summaryText.replace(/\n/g, '<br/>')}</p>`,
    });

    return { emailSent: true, emailWarning: null, recipient };
  },

  async renderSalesInvoicePdf(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const detail = await this.getSalesInvoiceDetail(id);
    const settings = await ensureFinanceSeedDefaults();

    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const bufferPromise = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    doc.fontSize(16).fillColor('#0f2d56').text(settings.companyLegalName, { align: 'left' });
    doc
      .fontSize(9)
      .fillColor('#334155')
      .text(
        `GSTIN: ${settings.companyGstin || 'Unregistered'}  |  State: ${settings.companyStateName} (${settings.companyStateCode})`,
      )
      .text(settings.companyAddress || '');
    doc.moveDown(0.5);
    doc.fontSize(14).fillColor('#0f2d56').text(`TAX INVOICE — ${detail.documentNumber}`, { align: 'right' });
    doc
      .fontSize(9)
      .fillColor('#0f172a')
      .text(`Issue Date: ${detail.issueDate}  |  Due Date: ${detail.dueDate ?? detail.issueDate}`, { align: 'right' })
      .text(`Status: ${detail.status.toUpperCase()}  |  FY: ${detail.financialYear ?? settings.financialYear}`, {
        align: 'right',
      });

    doc.moveDown(0.8);
    doc.fontSize(10).fillColor('#0f2d56').text('Bill To:');
    doc
      .fontSize(9)
      .fillColor('#0f172a')
      .text(detail.customerName)
      .text(`GSTIN: ${detail.customerGstin || 'N/A'}  |  Place of Supply: ${detail.placeOfSupply || settings.companyStateName}`)
      .text(detail.billingAddress || '');

    doc.moveDown(0.8);
    doc.fontSize(10).fillColor('#0f2d56').text(`Subject: ${detail.subject}`);
    doc.moveDown(0.4);

    detail.items.forEach((item, idx) => {
      doc
        .fontSize(9)
        .fillColor('#0f172a')
        .text(
          `${idx + 1}. ${item.description} [HSN/SAC: ${item.hsnSacCode || '—'}] | Qty: ${item.quantity} ${item.unitCode} x INR ${item.unitPrice} | Taxable: INR ${item.taxableAmount || item.lineSubtotal} | Tax (${item.taxRatePercent}%): INR ${item.lineTax} | Total: INR ${item.lineTotal}`,
        );
    });

    doc.moveDown(0.8);
    doc.fontSize(10).fillColor('#0f2d56').text('Tax & Amount Summary:');
    doc
      .fontSize(9)
      .fillColor('#0f172a')
      .text(`Taxable Subtotal: INR ${detail.subtotalAmount}`)
      .text(`CGST: INR ${detail.cgstAmount}  |  SGST: INR ${detail.sgstAmount}  |  IGST: INR ${detail.igstAmount}`)
      .text(`Round-Off: INR ${detail.roundOffAmount}`)
      .fontSize(11)
      .text(`Grand Total: INR ${detail.totalAmount}  |  Balance Due: INR ${detail.balanceDue.toFixed(2)}`);

    if (detail.termsAndConditions) {
      doc.moveDown(0.6);
      doc.fontSize(8).fillColor('#475569').text(`Terms: ${detail.termsAndConditions}`);
    }

    doc.end();
    const buffer = await bufferPromise;
    return { buffer, filename: `${detail.documentNumber}_Tax_Invoice.pdf` };
  },
};
