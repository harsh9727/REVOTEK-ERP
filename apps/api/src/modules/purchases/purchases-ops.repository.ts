import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type {
  CreatePurchaseBudgetInput,
  CreateQuotationComparisonInput,
  CreateQuotationInput,
  CreateRfqInput,
  CreateSupplierEvaluationInput,
  PurchaseBudgetRecord,
  PurchaseRfqRecord,
  QuotationComparisonRecord,
  SupplierPerformanceRecord,
  SupplierQuotationRecord,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  goodsReceiptItems,
  goodsReceipts,
  purchaseBudgetRevisions,
  purchaseBudgets,
  purchaseOrders,
  purchaseRequests,
  purchaseReturns,
  purchaseRfqItems,
  purchaseRfqs,
  purchaseRfqSuppliers,
  quotationComparisonItems,
  quotationComparisons,
  supplierEvaluations,
  supplierInvoices,
  supplierQuotationItems,
  supplierQuotations,
  suppliers,
} from '../../db/schema/index.js';
import { BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { generateNextPurchaseDocNumber, getPurchaseSettings } from './purchases-seed.helper.js';
import {
  computeSupplierOverallScore,
  evaluateBudgetUtilization,
  round2,
} from './purchases.utils.js';

export const purchasesOpsRepository = {
  // ---------------- RFQs ----------------
  async listRfqs(): Promise<PurchaseRfqRecord[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: purchaseRfqs.id,
        rfqNumber: purchaseRfqs.rfqNumber,
        rfqDate: purchaseRfqs.rfqDate,
        submissionDeadline: purchaseRfqs.submissionDeadline,
        requiredDeliveryDate: purchaseRfqs.requiredDeliveryDate,
        prNumber: purchaseRequests.requestNumber,
        deliveryLocation: purchaseRfqs.deliveryLocation,
        paymentTerms: purchaseRfqs.paymentTerms,
        warrantyRequirements: purchaseRfqs.warrantyRequirements,
        status: purchaseRfqs.status,
        createdAt: purchaseRfqs.createdAt,
      })
      .from(purchaseRfqs)
      .leftJoin(purchaseRequests, eq(purchaseRfqs.purchaseRequestId, purchaseRequests.id))
      .orderBy(desc(purchaseRfqs.createdAt));

    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return [];

    const [rfqSupRows, rfqItemRows] = await Promise.all([
      db
        .select({
          id: purchaseRfqSuppliers.id,
          rfqId: purchaseRfqSuppliers.rfqId,
          supplierId: purchaseRfqSuppliers.supplierId,
          supplierName: suppliers.name,
          supplierEmail: suppliers.email,
          emailSent: purchaseRfqSuppliers.emailSent,
          emailStatusMessage: purchaseRfqSuppliers.emailStatusMessage,
          responseStatus: purchaseRfqSuppliers.responseStatus,
          respondedAt: purchaseRfqSuppliers.respondedAt,
        })
        .from(purchaseRfqSuppliers)
        .innerJoin(suppliers, eq(purchaseRfqSuppliers.supplierId, suppliers.id))
        .where(inArray(purchaseRfqSuppliers.rfqId, ids)),
      db.select().from(purchaseRfqItems).where(inArray(purchaseRfqItems.rfqId, ids)),
    ]);

    return rows.map((r) => ({
      ...r,
      suppliers: rfqSupRows
        .filter((s) => s.rfqId === r.id)
        .map((s) => ({
          ...s,
          respondedAt: s.respondedAt ? s.respondedAt.toISOString() : null,
        })),
      items: rfqItemRows.filter((i) => i.rfqId === r.id),
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createRfq(input: CreateRfqInput, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();

    const createdId = await db.transaction(async (tx) => {
      const rfqNumber = await generateNextPurchaseDocNumber(
        tx,
        73015,
        'purchase_rfqs',
        'rfq_number',
        settings.rfqPrefix,
      );

      const [rfq] = await tx
        .insert(purchaseRfqs)
        .values({
          rfqNumber,
          rfqDate: input.rfqDate,
          submissionDeadline: input.submissionDeadline,
          requiredDeliveryDate: input.requiredDeliveryDate || null,
          purchaseRequestId: input.purchaseRequestId || null,
          warehouseId: input.warehouseId || settings.defaultWarehouseId || null,
          deliveryLocation: input.deliveryLocation || null,
          paymentTerms: input.paymentTerms || settings.defaultPaymentTerms,
          warrantyRequirements: input.warrantyRequirements || null,
          specifications: input.specifications || null,
          termsAndConditions: input.termsAndConditions || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status: 'draft',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(purchaseRfqItems).values(
        input.items.map((l) => ({
          rfqId: rfq!.id,
          itemId: l.itemId || null,
          itemName: l.itemName,
          specification: l.specification || null,
          quantity: l.quantity.toFixed(2),
          unitCode: l.unitCode || 'NOS',
        })),
      );

      await tx.insert(purchaseRfqSuppliers).values(
        input.supplierIds.map((supId) => ({
          rfqId: rfq!.id,
          supplierId: supId,
          emailSent: false,
          responseStatus: 'pending',
        })),
      );

      return rfq!.id;
    });

    if (input.sendNow) {
      await this.sendRfq(createdId, actorUserId);
    }

    const list = await this.listRfqs();
    return list.find((r) => r.id === createdId)!;
  },

  async sendRfq(rfqId: string, actorUserId: string) {
    const db = getDb();
    const settings = await getPurchaseSettings();
    const [rfq] = await db.select().from(purchaseRfqs).where(eq(purchaseRfqs.id, rfqId)).limit(1);
    if (!rfq) throw new NotFoundError('RFQ not found');

    const supRows = await db
      .select({
        linkId: purchaseRfqSuppliers.id,
        supplierName: suppliers.name,
        supplierEmail: suppliers.email,
      })
      .from(purchaseRfqSuppliers)
      .innerJoin(suppliers, eq(purchaseRfqSuppliers.supplierId, suppliers.id))
      .where(eq(purchaseRfqSuppliers.rfqId, rfqId));

    const smtpReady = isSmtpConfigured();
    let emailsDelivered = 0;

    for (const sup of supRows) {
      let emailSent = false;
      let statusMessage = 'SMTP not configured; share RFQ PDF manually.';
      if (sup.supplierEmail && smtpReady && settings.sendEmailOnRfq) {
        try {
          const subject = settings.rfqEmailTemplateSubject.replace('{{rfqNumber}}', rfq.rfqNumber);
          await sendMailMessage({
            to: sup.supplierEmail,
            subject,
            text: `Request for Quotation ${rfq.rfqNumber}. Submission Deadline: ${rfq.submissionDeadline}. Delivery Location: ${rfq.deliveryLocation || 'Revotek Warehouse'}.`,
            html: `<p>Dear ${sup.supplierName},</p><p>Revotek Elevators invites your quotation for <strong>${rfq.rfqNumber}</strong>.</p><p>Submission Deadline: <strong>${rfq.submissionDeadline}</strong></p>`,
          });
          emailSent = true;
          statusMessage = `Email transmitted to ${sup.supplierEmail}`;
          emailsDelivered += 1;
        } catch (err) {
          statusMessage = (err as Error).message;
        }
      } else if (!sup.supplierEmail) {
        statusMessage = 'Supplier has no email address on file.';
      }

      await db
        .update(purchaseRfqSuppliers)
        .set({
          emailSent,
          emailSentAt: emailSent ? new Date() : null,
          emailStatusMessage: statusMessage,
        })
        .where(eq(purchaseRfqSuppliers.id, sup.linkId));
    }

    await db
      .update(purchaseRfqs)
      .set({
        status: emailsDelivered > 0 ? 'sent' : 'awaiting_response',
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(purchaseRfqs.id, rfqId));

    return {
      rfqNumber: rfq.rfqNumber,
      totalSuppliers: supRows.length,
      emailsDelivered,
      smtpConfigured: smtpReady,
    };
  },

  async closeRfq(rfqId: string, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(purchaseRfqs)
      .set({ status: 'closed', updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(purchaseRfqs.id, rfqId))
      .returning();
    if (!updated) throw new NotFoundError('RFQ not found');
    return updated;
  },

  // ---------------- SUPPLIER QUOTATIONS ----------------
  async listQuotations(filters?: { rfqId?: string; supplierId?: string }): Promise<SupplierQuotationRecord[]> {
    const db = getDb();
    const conds = [];
    if (filters?.rfqId) conds.push(eq(supplierQuotations.rfqId, filters.rfqId));
    if (filters?.supplierId) conds.push(eq(supplierQuotations.supplierId, filters.supplierId));

    const rows = await db
      .select({
        id: supplierQuotations.id,
        quotationCode: supplierQuotations.quotationCode,
        rfqId: supplierQuotations.rfqId,
        rfqNumber: purchaseRfqs.rfqNumber,
        supplierId: supplierQuotations.supplierId,
        supplierName: suppliers.name,
        quotationNumber: supplierQuotations.quotationNumber,
        quotationDate: supplierQuotations.quotationDate,
        validUntil: supplierQuotations.validUntil,
        shippingCharges: supplierQuotations.shippingCharges,
        additionalCharges: supplierQuotations.additionalCharges,
        totalAmount: supplierQuotations.totalAmount,
        deliveryDays: supplierQuotations.deliveryDays,
        warrantyTerms: supplierQuotations.warrantyTerms,
        paymentTerms: supplierQuotations.paymentTerms,
        status: supplierQuotations.status,
        isSelected: supplierQuotations.isSelected,
        selectionLocked: supplierQuotations.selectionLocked,
        createdAt: supplierQuotations.createdAt,
      })
      .from(supplierQuotations)
      .innerJoin(suppliers, eq(supplierQuotations.supplierId, suppliers.id))
      .leftJoin(purchaseRfqs, eq(supplierQuotations.rfqId, purchaseRfqs.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(supplierQuotations.createdAt));

    const qIds = rows.map((r) => r.id);
    const lineRows =
      qIds.length > 0
        ? await db.select().from(supplierQuotationItems).where(inArray(supplierQuotationItems.quotationId, qIds))
        : [];

    return rows.map((r) => ({
      ...r,
      items: lineRows.filter((l) => l.quotationId === r.id),
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createQuotation(input: CreateQuotationInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const quotationCode = await generateNextPurchaseDocNumber(
        tx,
        73016,
        'supplier_quotations',
        'quotation_code',
        'QUO',
      );

      let linesTotal = 0;
      const computedLines = input.items.map((l) => {
        const gross = round2(l.offeredQuantity * l.unitPrice);
        const afterDisc = round2(gross - (gross * (l.discountPercent ?? 0)) / 100);
        const taxAmt = round2((afterDisc * (l.taxRate ?? 18)) / 100);
        const lineTotal = round2(afterDisc + taxAmt);
        linesTotal += lineTotal;
        return { ...l, taxAmount: taxAmt, lineTotal };
      });

      const grandTotal = round2(linesTotal + (input.shippingCharges ?? 0) + (input.additionalCharges ?? 0));

      const [quote] = await tx
        .insert(supplierQuotations)
        .values({
          quotationCode,
          rfqId: input.rfqId || null,
          supplierId: input.supplierId,
          quotationNumber: input.quotationNumber,
          quotationDate: input.quotationDate,
          validUntil: input.validUntil || null,
          shippingCharges: (input.shippingCharges ?? 0).toFixed(2),
          additionalCharges: (input.additionalCharges ?? 0).toFixed(2),
          totalAmount: grandTotal.toFixed(2),
          deliveryDays: input.deliveryDays ?? 7,
          warrantyTerms: input.warrantyTerms || null,
          paymentTerms: input.paymentTerms || null,
          supplierRemarks: input.supplierRemarks || null,
          negotiationNotes: input.negotiationNotes || null,
          attachmentMediaId: input.attachmentMediaId || null,
          status: input.submitNow ? 'submitted' : 'draft',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(supplierQuotationItems).values(
        computedLines.map((l) => ({
          quotationId: quote!.id,
          itemId: l.itemId || null,
          itemName: l.itemName,
          offeredQuantity: l.offeredQuantity.toFixed(2),
          unitPrice: l.unitPrice.toFixed(2),
          discountPercent: (l.discountPercent ?? 0).toFixed(2),
          taxRate: (l.taxRate ?? 18).toFixed(2),
          taxAmount: l.taxAmount.toFixed(2),
          lineTotal: l.lineTotal.toFixed(2),
          remarks: l.remarks || null,
        })),
      );

      if (input.rfqId) {
        await tx
          .update(purchaseRfqSuppliers)
          .set({ responseStatus: 'responded', respondedAt: new Date() })
          .where(
            and(
              eq(purchaseRfqSuppliers.rfqId, input.rfqId),
              eq(purchaseRfqSuppliers.supplierId, input.supplierId),
            ),
          );

        const supLinks = await tx
          .select({ responseStatus: purchaseRfqSuppliers.responseStatus })
          .from(purchaseRfqSuppliers)
          .where(eq(purchaseRfqSuppliers.rfqId, input.rfqId));
        const allResponded = supLinks.length > 0 && supLinks.every((s) => s.responseStatus === 'responded');
        await tx
          .update(purchaseRfqs)
          .set({ status: allResponded ? 'fully_responded' : 'partially_responded' })
          .where(eq(purchaseRfqs.id, input.rfqId));
      }

      return quote;
    });
  },

  // ---------------- QUOTATION COMPARISON ----------------
  async listComparisons(): Promise<QuotationComparisonRecord[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: quotationComparisons.id,
        comparisonNumber: quotationComparisons.comparisonNumber,
        title: quotationComparisons.title,
        rfqNumber: purchaseRfqs.rfqNumber,
        prNumber: purchaseRequests.requestNumber,
        status: quotationComparisons.status,
        selectionNotes: quotationComparisons.selectionNotes,
        createdAt: quotationComparisons.createdAt,
      })
      .from(quotationComparisons)
      .leftJoin(purchaseRfqs, eq(quotationComparisons.rfqId, purchaseRfqs.id))
      .leftJoin(purchaseRequests, eq(quotationComparisons.purchaseRequestId, purchaseRequests.id))
      .orderBy(desc(quotationComparisons.createdAt));

    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return [];

    const selRows = await db
      .select({
        id: quotationComparisonItems.id,
        comparisonId: quotationComparisonItems.comparisonId,
        quotationId: quotationComparisonItems.quotationId,
        quotationCode: supplierQuotations.quotationCode,
        supplierId: quotationComparisonItems.supplierId,
        supplierName: suppliers.name,
        itemId: quotationComparisonItems.itemId,
        itemName: quotationComparisonItems.itemName,
        selectedQuantity: quotationComparisonItems.selectedQuantity,
        unitPrice: quotationComparisonItems.unitPrice,
        lineTotal: quotationComparisonItems.lineTotal,
        isLowestPrice: quotationComparisonItems.isLowestPrice,
        selectionReason: quotationComparisonItems.selectionReason,
      })
      .from(quotationComparisonItems)
      .innerJoin(supplierQuotations, eq(quotationComparisonItems.quotationId, supplierQuotations.id))
      .innerJoin(suppliers, eq(quotationComparisonItems.supplierId, suppliers.id))
      .where(inArray(quotationComparisonItems.comparisonId, ids));

    return rows.map((r) => ({
      ...r,
      selections: selRows.filter((s) => s.comparisonId === r.id),
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createComparison(input: CreateQuotationComparisonInput, actorUserId: string) {
    for (const sel of input.selections) {
      if (!sel.isLowestPrice && (!sel.selectionReason || sel.selectionReason.trim().length < 5)) {
        throw new BadRequestError(
          `Selection reason is mandatory when selecting a non-lowest price supplier for '${sel.itemName}'.`,
        );
      }
    }

    const db = getDb();
    return db.transaction(async (tx) => {
      const comparisonNumber = await generateNextPurchaseDocNumber(
        tx,
        73017,
        'quotation_comparisons',
        'comparison_number',
        'COMP',
      );

      const [comp] = await tx
        .insert(quotationComparisons)
        .values({
          comparisonNumber,
          rfqId: input.rfqId || null,
          purchaseRequestId: input.purchaseRequestId || null,
          title: input.title,
          selectionNotes: input.selectionNotes || null,
          status: 'approved',
          approvedBy: actorUserId,
          approvedAt: new Date(),
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(quotationComparisonItems).values(
        input.selections.map((s) => ({
          comparisonId: comp!.id,
          quotationId: s.quotationId,
          quotationItemId: s.quotationItemId,
          supplierId: s.supplierId,
          itemId: s.itemId || null,
          itemName: s.itemName,
          selectedQuantity: s.selectedQuantity.toFixed(2),
          unitPrice: s.unitPrice.toFixed(2),
          lineTotal: s.lineTotal.toFixed(2),
          isLowestPrice: s.isLowestPrice,
          selectionReason: s.selectionReason || null,
        })),
      );

      const selectedQuoteIds = Array.from(new Set(input.selections.map((s) => s.quotationId)));
      for (const qId of selectedQuoteIds) {
        await tx
          .update(supplierQuotations)
          .set({ status: 'selected', isSelected: true, selectionLocked: true, updatedBy: actorUserId })
          .where(eq(supplierQuotations.id, qId));
      }

      return comp;
    });
  },

  // ---------------- PURCHASE BUDGETS ----------------
  async listBudgets(financialYear?: string): Promise<PurchaseBudgetRecord[]> {
    const db = getDb();
    const settings = await getPurchaseSettings();
    const conds = financialYear ? [eq(purchaseBudgets.financialYear, financialYear)] : [];

    const rows = await db
      .select({
        id: purchaseBudgets.id,
        budgetNumber: purchaseBudgets.budgetNumber,
        financialYear: purchaseBudgets.financialYear,
        departmentId: purchaseBudgets.departmentId,
        departmentName: departments.name,
        projectCode: purchaseBudgets.projectCode,
        projectName: purchaseBudgets.projectName,
        budgetCategory: purchaseBudgets.budgetCategory,
        allocatedAmount: purchaseBudgets.allocatedAmount,
        status: purchaseBudgets.status,
        createdAt: purchaseBudgets.createdAt,
      })
      .from(purchaseBudgets)
      .leftJoin(departments, eq(purchaseBudgets.departmentId, departments.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(purchaseBudgets.createdAt));

    if (rows.length === 0) return [];

    const budgetIds = rows.map((r) => r.id);
    const [poAggs, invAggs] = await Promise.all([
      db
        .select({
          budgetId: purchaseOrders.budgetId,
          total: sql<string>`COALESCE(SUM(${purchaseOrders.totalAmount}), 0)::text`,
        })
        .from(purchaseOrders)
        .where(
          and(
            inArray(purchaseOrders.budgetId, budgetIds),
            isNull(purchaseOrders.deletedAt),
            inArray(purchaseOrders.status, [
              'pending_approval',
              'approved',
              'sent_to_supplier',
              'acknowledged',
              'in_progress',
              'partially_received',
              'received',
              'closed',
            ]),
          ),
        )
        .groupBy(purchaseOrders.budgetId),
      db
        .select({
          budgetId: purchaseOrders.budgetId,
          total: sql<string>`COALESCE(SUM(${supplierInvoices.totalAmount}), 0)::text`,
        })
        .from(supplierInvoices)
        .innerJoin(purchaseOrders, eq(supplierInvoices.purchaseOrderId, purchaseOrders.id))
        .where(and(inArray(purchaseOrders.budgetId, budgetIds), isNull(supplierInvoices.deletedAt)))
        .groupBy(purchaseOrders.budgetId),
    ]);

    const poMap = new Map(poAggs.map((p) => [p.budgetId!, Number(p.total)]));
    const invMap = new Map(invAggs.map((i) => [i.budgetId!, Number(i.total)]));

    return rows.map((r) => {
      const actual = round2(invMap.get(r.id) ?? 0);
      const poTotal = round2(poMap.get(r.id) ?? 0);
      const committed = Math.max(0, round2(poTotal - actual));
      const metrics = evaluateBudgetUtilization({
        allocatedAmount: Number(r.allocatedAmount),
        committedAmount: committed,
        actualAmount: actual,
        warningPercent: settings.budgetWarningPercent,
        criticalPercent: settings.budgetCriticalPercent,
      });

      return {
        id: r.id,
        budgetNumber: r.budgetNumber,
        financialYear: r.financialYear,
        departmentId: r.departmentId,
        departmentName: r.departmentName ?? null,
        projectCode: r.projectCode,
        projectName: r.projectName,
        budgetCategory: r.budgetCategory,
        allocatedAmount: metrics.allocatedAmount,
        committedAmount: metrics.committedAmount,
        actualAmount: metrics.actualAmount,
        remainingAmount: metrics.remainingAmount,
        utilizationPercent: metrics.utilizationPercent,
        alertLevel: metrics.alertLevel,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
      };
    });
  },

  async createBudget(input: CreatePurchaseBudgetInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const budgetNumber = await generateNextPurchaseDocNumber(
        tx,
        73018,
        'purchase_budgets',
        'budget_number',
        'BUD',
      );
      const [created] = await tx
        .insert(purchaseBudgets)
        .values({
          budgetNumber,
          financialYear: input.financialYear,
          departmentId: input.departmentId || null,
          projectCode: input.projectCode || null,
          projectName: input.projectName || null,
          budgetCategory: input.budgetCategory,
          allocatedAmount: input.allocatedAmount.toFixed(2),
          notes: input.notes || null,
          status: 'pending_approval',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async decideBudget(
    id: string,
    input: { decision: 'approved' | 'rejected' | 'revise'; revisedAmount?: number; remarks?: string },
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [b] = await tx.select().from(purchaseBudgets).where(eq(purchaseBudgets.id, id)).limit(1);
      if (!b) throw new NotFoundError('Purchase budget not found');

      if (input.decision === 'revise') {
        if (!input.revisedAmount || input.revisedAmount <= 0) {
          throw new BadRequestError('Positive revised amount is required');
        }
        await tx.insert(purchaseBudgetRevisions).values({
          budgetId: id,
          previousAmount: b.allocatedAmount,
          newAmount: input.revisedAmount.toFixed(2),
          remarks: input.remarks || null,
          changedBy: actorUserId,
        });
        const [updated] = await tx
          .update(purchaseBudgets)
          .set({
            allocatedAmount: input.revisedAmount.toFixed(2),
            status: 'revised',
            approvedBy: actorUserId,
            approvedAt: new Date(),
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(purchaseBudgets.id, id))
          .returning();
        return updated;
      }

      const [updated] = await tx
        .update(purchaseBudgets)
        .set({
          status: input.decision,
          approvedBy: input.decision === 'approved' ? actorUserId : null,
          approvedAt: input.decision === 'approved' ? new Date() : null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseBudgets.id, id))
        .returning();
      return updated;
    });
  },

  // ---------------- SUPPLIER PERFORMANCE ----------------
  async listSupplierPerformance(): Promise<SupplierPerformanceRecord[]> {
    const db = getDb();
    const [supRows, poRows, grnRows, invRows, retRows, evalRows] = await Promise.all([
      db.select().from(suppliers).where(isNull(suppliers.deletedAt)).orderBy(suppliers.name),
      db
        .select({
          id: purchaseOrders.id,
          supplierId: purchaseOrders.supplierId,
          orderDate: purchaseOrders.orderDate,
          expectedDate: purchaseOrders.expectedDate,
          status: purchaseOrders.status,
          totalAmount: purchaseOrders.totalAmount,
        })
        .from(purchaseOrders)
        .where(isNull(purchaseOrders.deletedAt)),
      db
        .select({
          supplierId: purchaseOrders.supplierId,
          orderDate: purchaseOrders.orderDate,
          expectedDate: purchaseOrders.expectedDate,
          receivedDate: goodsReceipts.receivedDate,
          receivedQty: goodsReceiptItems.receivedQuantity,
          rejectedQty: goodsReceiptItems.rejectedQuantity,
        })
        .from(goodsReceipts)
        .innerJoin(purchaseOrders, eq(goodsReceipts.purchaseOrderId, purchaseOrders.id))
        .leftJoin(goodsReceiptItems, eq(goodsReceiptItems.goodsReceiptId, goodsReceipts.id)),
      db
        .select({
          supplierId: supplierInvoices.supplierId,
          totalAmount: supplierInvoices.totalAmount,
          paidAmount: supplierInvoices.paidAmount,
        })
        .from(supplierInvoices)
        .where(isNull(supplierInvoices.deletedAt)),
      db
        .select({
          supplierId: purchaseReturns.supplierId,
          quantity: purchaseReturns.quantity,
        })
        .from(purchaseReturns),
      db.select().from(supplierEvaluations).orderBy(desc(supplierEvaluations.evaluationDate)),
    ]);

    return supRows.map((sup) => {
      const sPos = poRows.filter((p) => p.supplierId === sup.id && p.status !== 'cancelled');
      const totalOrders = sPos.length;
      const pendingOrders = sPos.filter((p) =>
        ['draft', 'pending_approval', 'approved', 'sent_to_supplier', 'acknowledged', 'in_progress', 'partially_received'].includes(p.status),
      ).length;
      const totalPurchaseValue = round2(sPos.reduce((s, p) => s + Number(p.totalAmount), 0));

      const sInv = invRows.filter((i) => i.supplierId === sup.id);
      const outstandingPayables = round2(
        sInv.reduce((s, i) => s + Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)), 0),
      );

      const sGrns = grnRows.filter((g) => g.supplierId === sup.id);
      const grnsWithExpected = sGrns.filter((g) => Boolean(g.expectedDate));
      const delayedDeliveries = grnsWithExpected.filter((g) => g.receivedDate > g.expectedDate!).length;
      const onTimeDeliveryPercent =
        grnsWithExpected.length > 0
          ? round2(((grnsWithExpected.length - delayedDeliveries) / grnsWithExpected.length) * 100)
          : null;

      const totalRec = sGrns.reduce((s, g) => s + Number(g.receivedQty ?? 0), 0);
      const totalRej = sGrns.reduce((s, g) => s + Number(g.rejectedQty ?? 0), 0);
      const rejectedMaterialPercent = totalRec > 0 ? round2((totalRej / totalRec) * 100) : null;

      const retQty = retRows
        .filter((r) => r.supplierId === sup.id)
        .reduce((s, r) => s + Number(r.quantity), 0);
      const returnPercent = totalRec > 0 ? round2((retQty / totalRec) * 100) : null;

      const deliveryDaysList = sGrns
        .map((g) => Math.max(0, Math.round((Date.parse(g.receivedDate) - Date.parse(g.orderDate)) / 86_400_000)))
        .filter((n) => !Number.isNaN(n));
      const avgDeliveryDays =
        deliveryDaysList.length > 0
          ? round2(deliveryDaysList.reduce((a, b) => a + b, 0) / deliveryDaysList.length)
          : null;

      const sEvals = evalRows.filter((e) => e.supplierId === sup.id);
      const manualRating = sup.rating
        ? Number(sup.rating)
        : sEvals.length > 0
          ? Number(sEvals[0]!.overallScore)
          : null;

      return {
        supplierId: sup.id,
        supplierCode: sup.supplierCode,
        supplierName: sup.name,
        supplierCategory: sup.supplierCategory,
        totalOrders,
        pendingOrders,
        totalPurchaseValue,
        outstandingPayables,
        onTimeDeliveryPercent,
        delayedDeliveries,
        rejectedMaterialPercent,
        returnPercent,
        avgDeliveryDays,
        manualRating,
        latestEvaluationDate: sEvals[0]?.evaluationDate ?? null,
        evaluationCount: sEvals.length,
      };
    });
  },

  async createSupplierEvaluation(input: CreateSupplierEvaluationInput, actorUserId: string) {
    const db = getDb();
    const overallScore = computeSupplierOverallScore(input);
    return db.transaction(async (tx) => {
      const [sup] = await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, input.supplierId)).limit(1);
      if (!sup) throw new NotFoundError('Supplier not found');

      const [evalRow] = await tx
        .insert(supplierEvaluations)
        .values({
          supplierId: input.supplierId,
          evaluationDate: input.evaluationDate,
          qualityScore: input.qualityScore,
          deliveryScore: input.deliveryScore,
          pricingScore: input.pricingScore,
          communicationScore: input.communicationScore,
          supportScore: input.supportScore,
          overallScore: overallScore.toFixed(2),
          remarks: input.remarks || null,
          evaluatorUserId: actorUserId,
        })
        .returning();

      await tx
        .update(suppliers)
        .set({ rating: overallScore.toFixed(2), updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(suppliers.id, input.supplierId));

      return evalRow;
    });
  },
};
