import { and, desc, eq, gte, ilike, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import type {
  AgeingBucket,
  CreateIncomeInput,
  FinanceIncomeItem,
  FinanceListQuery,
  IncomeCategory,
  IncomeStatus,
  PaymentMode,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcBillingSchedules,
  amcContracts,
  commercialDocuments,
  customerPayments,
  customers,
  expenses,
  financeApprovalRequests,
  financeFollowUps,
  financeIncomes,
  financePaymentAllocations,
  financeSupplierPaymentAllocations,
  supplierInvoices,
  supplierPayments,
  suppliers,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { ensureFinanceSeedDefaults } from './finance-seed.helper.js';
import {
  fromPaise,
  generateNextFinanceSequenceNumber,
  round2,
  splitGstAmount,
  toPaise,
} from './finance.utils.js';

function classifyAgeingBucket(daysOverdue: number): AgeingBucket {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return 'days_1_30';
  if (daysOverdue <= 60) return 'days_31_60';
  if (daysOverdue <= 90) return 'days_61_90';
  return 'days_90_plus';
}

function daysBetween(fromDateStr: string, toDateStr: string): number {
  const fromMs = new Date(`${fromDateStr}T00:00:00Z`).getTime();
  const toMs = new Date(`${toDateStr}T00:00:00Z`).getTime();
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.floor((toMs - fromMs) / 86400000);
}

export const financeOpsRepository = {
  // ---------------- Phase 2: Income Management ----------------
  async listIncomes(
    query: FinanceListQuery,
  ): Promise<{ items: FinanceIncomeItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(financeIncomes.deletedAt)];

    if (query.status && query.status !== 'all') {
      conds.push(eq(financeIncomes.status, query.status));
    }
    if (query.customerId) conds.push(eq(financeIncomes.customerId, query.customerId));
    if (query.fromDate) conds.push(gte(financeIncomes.incomeDate, query.fromDate));
    if (query.toDate) conds.push(lte(financeIncomes.incomeDate, query.toDate));
    if (query.minAmount !== undefined) {
      conds.push(gte(financeIncomes.totalAmount, query.minAmount.toFixed(2)));
    }
    if (query.maxAmount !== undefined) {
      conds.push(lte(financeIncomes.totalAmount, query.maxAmount.toFixed(2)));
    }
    if (query.search) {
      const term = `%${query.search}%`;
      conds.push(
        or(
          ilike(financeIncomes.incomeNumber, term),
          ilike(financeIncomes.description, term),
          ilike(financeIncomes.transactionRef, term),
          ilike(customers.companyName, term),
        )!,
      );
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(financeIncomes)
      .leftJoin(customers, eq(financeIncomes.customerId, customers.id))
      .where(whereClause);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const rows = await db
      .select({
        id: financeIncomes.id,
        incomeNumber: financeIncomes.incomeNumber,
        category: financeIncomes.category,
        subcategory: financeIncomes.subcategory,
        incomeDate: financeIncomes.incomeDate,
        customerId: financeIncomes.customerId,
        customerName: customers.companyName,
        amcContractNumber: amcContracts.contractNumber,
        projectCode: financeIncomes.projectCode,
        invoiceNumber: commercialDocuments.documentNumber,
        amount: financeIncomes.amount,
        discountAmount: financeIncomes.discountAmount,
        taxableAmount: financeIncomes.taxableAmount,
        cgstAmount: financeIncomes.cgstAmount,
        sgstAmount: financeIncomes.sgstAmount,
        igstAmount: financeIncomes.igstAmount,
        totalAmount: financeIncomes.totalAmount,
        receivedAmount: financeIncomes.receivedAmount,
        paymentMode: financeIncomes.paymentMode,
        transactionRef: financeIncomes.transactionRef,
        description: financeIncomes.description,
        status: financeIncomes.status,
        createdAt: financeIncomes.createdAt,
      })
      .from(financeIncomes)
      .leftJoin(customers, eq(financeIncomes.customerId, customers.id))
      .leftJoin(amcContracts, eq(financeIncomes.amcContractId, amcContracts.id))
      .leftJoin(
        commercialDocuments,
        eq(financeIncomes.invoiceDocumentId, commercialDocuments.id),
      )
      .where(whereClause)
      .orderBy(desc(financeIncomes.incomeDate), desc(financeIncomes.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      totalItems: countRow?.count ?? 0,
      items: rows.map((r) => ({
        id: r.id,
        incomeNumber: r.incomeNumber,
        category: r.category as IncomeCategory,
        subcategory: r.subcategory,
        incomeDate: r.incomeDate,
        customerId: r.customerId,
        customerName: r.customerName,
        amcContractNumber: r.amcContractNumber,
        projectCode: r.projectCode,
        invoiceNumber: r.invoiceNumber,
        amount: r.amount,
        discountAmount: r.discountAmount,
        taxableAmount: r.taxableAmount,
        gstAmount: (Number(r.cgstAmount) + Number(r.sgstAmount) + Number(r.igstAmount)).toFixed(2),
        totalAmount: r.totalAmount,
        receivedAmount: r.receivedAmount,
        paymentMode: r.paymentMode,
        transactionRef: r.transactionRef,
        description: r.description,
        status: r.status as IncomeStatus,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async createIncome(input: CreateIncomeInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.invoiceDocumentId) {
        const [dup] = await tx
          .select({ id: financeIncomes.id, incomeNumber: financeIncomes.incomeNumber })
          .from(financeIncomes)
          .where(
            and(
              eq(financeIncomes.invoiceDocumentId, input.invoiceDocumentId),
              ne(financeIncomes.status, 'cancelled'),
              isNull(financeIncomes.deletedAt),
            ),
          )
          .limit(1);
        if (dup) {
          throw new ConflictError(
            `Invoice already linked to income entry ${dup.incomeNumber}. Duplicate invoice income entries are disallowed.`,
          );
        }
      }

      const incomeNumber = await generateNextFinanceSequenceNumber(
        tx,
        'finance_incomes',
        'income_number',
        settings.incomePrefix,
        73012,
      );

      const basePaise = toPaise(input.amount);
      const discountPaise = Math.min(basePaise, toPaise(input.discountAmount ?? 0));
      const taxableAmount = fromPaise(basePaise - discountPaise);
      const gst = splitGstAmount(taxableAmount, input.gstRatePercent ?? 0, input.isInterstate);
      const status: IncomeStatus = input.submitForApproval ? 'pending_approval' : 'draft';

      const [created] = await tx
        .insert(financeIncomes)
        .values({
          incomeNumber,
          category: input.category,
          subcategory: input.subcategory?.trim() || null,
          incomeDate: input.incomeDate,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          elevatorId: input.elevatorId || null,
          amcContractId: input.amcContractId || null,
          projectCode: input.projectCode?.trim() || null,
          serviceComplaintId: input.serviceComplaintId || null,
          invoiceDocumentId: input.invoiceDocumentId || null,
          amount: input.amount.toFixed(2),
          discountAmount: fromPaise(discountPaise).toFixed(2),
          taxableAmount: taxableAmount.toFixed(2),
          gstRatePercent: (input.gstRatePercent ?? 0).toFixed(2),
          cgstAmount: gst.cgstAmount.toFixed(2),
          sgstAmount: gst.sgstAmount.toFixed(2),
          igstAmount: gst.igstAmount.toFixed(2),
          totalAmount: gst.totalAmount.toFixed(2),
          receivedAmount: '0.00',
          paymentMode: input.paymentMode,
          accountId: input.accountId || null,
          transactionRef: input.transactionRef?.trim() || null,
          description: input.description,
          attachmentMediaId: input.attachmentMediaId || null,
          status,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (created && status === 'pending_approval') {
        await tx.insert(financeApprovalRequests).values({
          entityType: 'income',
          entityId: created.id,
          referenceNumber: created.incomeNumber,
          stageLevel: 1,
          approverRoleCode:
            gst.totalAmount >= settings.level1ApprovalLimit ? 'finance_manager' : 'accountant',
          amount: gst.totalAmount.toFixed(2),
          decision: 'pending',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return created;
    });
  },

  async updateDraftIncome(id: string, input: Partial<CreateIncomeInput>, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(financeIncomes)
      .where(and(eq(financeIncomes.id, id), isNull(financeIncomes.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Income record not found');
    if (existing.status !== 'draft') {
      throw new ConflictError(`Only draft income records can be edited (status: '${existing.status}')`);
    }

    const amount = input.amount ?? Number(existing.amount);
    const discount = input.discountAmount ?? Number(existing.discountAmount);
    const basePaise = toPaise(amount);
    const discountPaise = Math.min(basePaise, toPaise(discount));
    const taxableAmount = fromPaise(basePaise - discountPaise);
    const gstRate = input.gstRatePercent ?? Number(existing.gstRatePercent);
    const isInterstate = input.isInterstate ?? Number(existing.igstAmount) > 0;
    const gst = splitGstAmount(taxableAmount, gstRate, isInterstate);

    const [updated] = await db
      .update(financeIncomes)
      .set({
        ...(input.category ? { category: input.category } : {}),
        ...(input.subcategory !== undefined ? { subcategory: input.subcategory?.trim() || null } : {}),
        ...(input.incomeDate ? { incomeDate: input.incomeDate } : {}),
        ...(input.customerId !== undefined ? { customerId: input.customerId || null } : {}),
        ...(input.amcContractId !== undefined ? { amcContractId: input.amcContractId || null } : {}),
        ...(input.projectCode !== undefined ? { projectCode: input.projectCode?.trim() || null } : {}),
        ...(input.paymentMode ? { paymentMode: input.paymentMode } : {}),
        ...(input.transactionRef !== undefined ? { transactionRef: input.transactionRef?.trim() || null } : {}),
        ...(input.description ? { description: input.description } : {}),
        amount: amount.toFixed(2),
        discountAmount: fromPaise(discountPaise).toFixed(2),
        taxableAmount: taxableAmount.toFixed(2),
        gstRatePercent: gstRate.toFixed(2),
        cgstAmount: gst.cgstAmount.toFixed(2),
        sgstAmount: gst.sgstAmount.toFixed(2),
        igstAmount: gst.igstAmount.toFixed(2),
        totalAmount: gst.totalAmount.toFixed(2),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(financeIncomes.id, id))
      .returning();
    return updated;
  },

  async submitIncome(id: string, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(financeIncomes)
        .where(and(eq(financeIncomes.id, id), isNull(financeIncomes.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Income record not found');
      if (existing.status !== 'draft') {
        throw new ConflictError(`Income in status '${existing.status}' cannot be submitted`);
      }
      const [updated] = await tx
        .update(financeIncomes)
        .set({ status: 'pending_approval', updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(financeIncomes.id, id))
        .returning();

      await tx.insert(financeApprovalRequests).values({
        entityType: 'income',
        entityId: id,
        referenceNumber: existing.incomeNumber,
        stageLevel: 1,
        approverRoleCode:
          Number(existing.totalAmount) >= settings.level1ApprovalLimit
            ? 'finance_manager'
            : 'accountant',
        amount: existing.totalAmount,
        decision: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      return updated;
    });
  },

  async decideIncome(
    id: string,
    decision: 'approved' | 'rejected' | 'fully_received',
    comments: string | undefined,
    actorUserId: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(financeIncomes)
        .where(and(eq(financeIncomes.id, id), isNull(financeIncomes.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Income record not found');
      if (!settings.allowSelfApproval && existing.createdBy && existing.createdBy === actorUserId) {
        throw new ForbiddenError('Self-approval of income is disabled in Finance Settings.');
      }

      const nextStatus = decision === 'rejected' ? 'cancelled' : decision;
      const receivedAmount = decision === 'fully_received' ? existing.totalAmount : existing.receivedAmount;

      const [updated] = await tx
        .update(financeIncomes)
        .set({
          status: nextStatus,
          receivedAmount,
          approvedBy: actorUserId,
          approvedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(financeIncomes.id, id))
        .returning();

      await tx
        .update(financeApprovalRequests)
        .set({
          decision: decision === 'rejected' ? 'rejected' : 'approved',
          comments: comments?.trim() || null,
          decidedBy: actorUserId,
          decidedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financeApprovalRequests.entityType, 'income'),
            eq(financeApprovalRequests.entityId, id),
            eq(financeApprovalRequests.decision, 'pending'),
          ),
        );

      return updated;
    });
  },

  async cancelIncome(id: string, reason: string, actorUserId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestError('Cancellation reason is required (min 3 characters)');
    }
    const db = getDb();
    const [existing] = await db
      .select()
      .from(financeIncomes)
      .where(and(eq(financeIncomes.id, id), isNull(financeIncomes.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Income record not found');
    const [updated] = await db
      .update(financeIncomes)
      .set({
        status: 'cancelled',
        cancellationReason: reason.trim(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(financeIncomes.id, id))
      .returning();
    return updated;
  },

  async listApprovalRequests(decision = 'pending') {
    const db = getDb();
    const conds: SQL[] = [];
    if (decision && decision !== 'all') {
      conds.push(eq(financeApprovalRequests.decision, decision));
    }
    return db
      .select()
      .from(financeApprovalRequests)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(financeApprovalRequests.createdAt))
      .limit(100);
  },

  // ---------------- Phase 4: Multi-Allocation Customer Payments & AR ----------------
  async recordMultiCustomerPayment(
    input: {
      customerId: string;
      paymentDate: string;
      amount: number;
      paymentMode: PaymentMode;
      accountId?: string | null;
      bankCharges?: number;
      referenceNo?: string;
      notes?: string;
      allocations: Array<{ invoiceDocumentId: string; amount: number }>;
    },
    actorUserId: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const totalPaymentPaise = toPaise(input.amount);
      if (totalPaymentPaise <= 0) throw new BadRequestError('Payment amount must be positive');

      let totalAllocatedPaise = 0;
      for (const alloc of input.allocations) {
        if (alloc.amount <= 0) throw new BadRequestError('Allocation amount must be positive');
        totalAllocatedPaise += toPaise(alloc.amount);
      }
      if (totalAllocatedPaise > totalPaymentPaise) {
        throw new BadRequestError('Allocated total cannot exceed payment amount');
      }

      const receiptNumber = await generateNextFinanceSequenceNumber(
        tx,
        'customer_payments',
        'receipt_number',
        settings.receiptPrefix,
        73015,
      );

      const unallocatedPaise = totalPaymentPaise - totalAllocatedPaise;
      const status =
        totalAllocatedPaise === 0
          ? 'confirmed'
          : unallocatedPaise === 0
            ? 'fully_allocated'
            : 'partially_allocated';

      const [payment] = await tx
        .insert(customerPayments)
        .values({
          receiptNumber,
          customerId: input.customerId,
          invoiceDocumentId: input.allocations[0]?.invoiceDocumentId ?? null,
          paymentDate: input.paymentDate,
          amount: fromPaise(totalPaymentPaise).toFixed(2),
          allocatedAmount: fromPaise(totalAllocatedPaise).toFixed(2),
          unallocatedAmount: fromPaise(unallocatedPaise).toFixed(2),
          bankCharges: (input.bankCharges ?? 0).toFixed(2),
          paymentMode: input.paymentMode,
          accountId: input.accountId || null,
          status,
          referenceNo: input.referenceNo || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!payment) throw new BadRequestError('Unable to create customer payment');

      for (const alloc of input.allocations) {
        const [inv] = await tx
          .select()
          .from(commercialDocuments)
          .where(
            and(
              eq(commercialDocuments.id, alloc.invoiceDocumentId),
              eq(commercialDocuments.customerId, input.customerId),
              isNull(commercialDocuments.deletedAt),
            ),
          )
          .for('update')
          .limit(1);
        if (!inv) throw new NotFoundError('Invoice not found for this customer');
        if (inv.status === 'cancelled' || inv.status === 'draft') {
          throw new BadRequestError(`Invoice ${inv.documentNumber} is '${inv.status}' and cannot accept payment`);
        }

        const due = round2(Number(inv.totalAmount) - Number(inv.paidAmount));
        if (alloc.amount > due + 0.01) {
          throw new BadRequestError(
            `Allocation (${alloc.amount}) exceeds invoice ${inv.documentNumber} due (${due.toFixed(2)})`,
          );
        }

        const nextPaid = round2(Number(inv.paidAmount) + alloc.amount);
        const nextStatus = nextPaid >= Number(inv.totalAmount) - 0.01 ? 'paid' : 'partially_paid';

        await tx
          .update(commercialDocuments)
          .set({
            paidAmount: nextPaid.toFixed(2),
            status: nextStatus,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(commercialDocuments.id, inv.id));

        await tx
          .update(amcBillingSchedules)
          .set({
            status: nextStatus === 'paid' ? 'paid' : 'partially_paid',
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(amcBillingSchedules.commercialDocumentId, inv.id));

        await tx.insert(financePaymentAllocations).values({
          paymentId: payment.id,
          invoiceDocumentId: inv.id,
          allocatedAmount: alloc.amount.toFixed(2),
          allocationDate: input.paymentDate,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return payment;
    });
  },

  async reverseCustomerPayment(id: string, reason: string, actorUserId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestError('Reversal reason is required (min 3 characters)');
    }
    const db = getDb();
    return db.transaction(async (tx) => {
      const [pay] = await tx
        .select()
        .from(customerPayments)
        .where(eq(customerPayments.id, id))
        .for('update')
        .limit(1);
      if (!pay) throw new NotFoundError('Customer payment not found');
      if (pay.status === 'reversed') {
        throw new ConflictError('Customer payment is already reversed');
      }

      const allocs = await tx
        .select()
        .from(financePaymentAllocations)
        .where(eq(financePaymentAllocations.paymentId, id));

      const pairs =
        allocs.length > 0
          ? allocs.map((a) => ({ invoiceId: a.invoiceDocumentId, amt: Number(a.allocatedAmount) }))
          : pay.invoiceDocumentId
            ? [{ invoiceId: pay.invoiceDocumentId, amt: Number(pay.amount) }]
            : [];

      for (const pair of pairs) {
        const [inv] = await tx
          .select()
          .from(commercialDocuments)
          .where(eq(commercialDocuments.id, pair.invoiceId))
          .for('update')
          .limit(1);
        if (!inv) continue;
        const revertedPaid = Math.max(0, round2(Number(inv.paidAmount) - pair.amt));
        const nextStatus = revertedPaid <= 0 ? 'issued' : 'partially_paid';
        await tx
          .update(commercialDocuments)
          .set({
            paidAmount: revertedPaid.toFixed(2),
            status: nextStatus,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(commercialDocuments.id, inv.id));
      }

      const [updated] = await tx
        .update(customerPayments)
        .set({
          status: 'reversed',
          reversedBy: actorUserId,
          reversedAt: new Date(),
          reversalReason: reason.trim(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customerPayments.id, id))
        .returning();
      return updated;
    });
  },

  // ---------------- Phase 5: Multi-Allocation Supplier Payments & AP ----------------
  async recordMultiSupplierPayment(
    input: {
      supplierId: string;
      paymentDate: string;
      amount: number;
      paymentMode: PaymentMode;
      accountId?: string | null;
      referenceNo?: string;
      notes?: string;
      allocations: Array<{ supplierInvoiceId: string; amount: number }>;
    },
    actorUserId: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const totalPaise = toPaise(input.amount);
      if (totalPaise <= 0) throw new BadRequestError('Payment amount must be positive');

      let allocPaise = 0;
      for (const a of input.allocations) {
        if (a.amount <= 0) throw new BadRequestError('Allocation amount must be positive');
        allocPaise += toPaise(a.amount);
      }
      if (allocPaise > totalPaise) {
        throw new BadRequestError('Allocated bill total cannot exceed supplier payment amount');
      }

      const voucherNumber = await generateNextFinanceSequenceNumber(
        tx,
        'supplier_payments',
        'voucher_number',
        settings.paymentVoucherPrefix,
        73021,
      );

      const unallocPaise = totalPaise - allocPaise;
      const [created] = await tx
        .insert(supplierPayments)
        .values({
          voucherNumber,
          supplierId: input.supplierId,
          supplierInvoiceId: input.allocations[0]?.supplierInvoiceId ?? null,
          paymentDate: input.paymentDate,
          amount: fromPaise(totalPaise).toFixed(2),
          allocatedAmount: fromPaise(allocPaise).toFixed(2),
          unallocatedAmount: fromPaise(unallocPaise).toFixed(2),
          paymentMode: input.paymentMode,
          accountId: input.accountId || null,
          status: 'confirmed',
          referenceNo: input.referenceNo || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      if (!created) throw new BadRequestError('Unable to create supplier payment');

      for (const alloc of input.allocations) {
        const [bill] = await tx
          .select()
          .from(supplierInvoices)
          .where(
            and(
              eq(supplierInvoices.id, alloc.supplierInvoiceId),
              eq(supplierInvoices.supplierId, input.supplierId),
              isNull(supplierInvoices.deletedAt),
            ),
          )
          .for('update')
          .limit(1);
        if (!bill) throw new NotFoundError('Supplier invoice not found');

        const due = round2(Number(bill.totalAmount) - Number(bill.paidAmount));
        if (alloc.amount > due + 0.01) {
          throw new BadRequestError(
            `Allocation (${alloc.amount}) exceeds supplier bill ${bill.invoiceNumber} due (${due.toFixed(2)})`,
          );
        }

        const nextPaid = round2(Number(bill.paidAmount) + alloc.amount);
        const nextStatus = nextPaid >= Number(bill.totalAmount) - 0.01 ? 'paid' : 'partially_paid';

        await tx
          .update(supplierInvoices)
          .set({
            paidAmount: nextPaid.toFixed(2),
            status: nextStatus,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(supplierInvoices.id, bill.id));

        await tx.insert(financeSupplierPaymentAllocations).values({
          paymentId: created.id,
          supplierInvoiceId: bill.id,
          allocatedAmount: alloc.amount.toFixed(2),
          allocationDate: input.paymentDate,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return created;
    });
  },

  async listReceivablesAgeing(asOfDate?: string) {
    const db = getDb();
    const reportDate = asOfDate || new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        id: commercialDocuments.id,
        documentNumber: commercialDocuments.documentNumber,
        customerId: commercialDocuments.customerId,
        partyName: customers.companyName,
        amcContractId: commercialDocuments.amcContractId,
        projectCode: commercialDocuments.projectCode,
        issueDate: commercialDocuments.issueDate,
        dueDate: sql<string>`COALESCE(${commercialDocuments.dueDate}, ${commercialDocuments.issueDate})`,
        totalAmount: commercialDocuments.totalAmount,
        paidAmount: commercialDocuments.paidAmount,
        status: commercialDocuments.status,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(
        and(
          isNull(commercialDocuments.deletedAt),
          eq(commercialDocuments.documentType, 'invoice'),
          sql`${commercialDocuments.status} IN ('approved', 'issued', 'sent', 'viewed', 'partially_paid')`,
        ),
      )
      .orderBy(commercialDocuments.dueDate);

    return rows
      .map((r) => {
        const balanceDue = Math.max(0, round2(Number(r.totalAmount) - Number(r.paidAmount)));
        const daysOverdue = daysBetween(r.dueDate, reportDate);
        return {
          ...r,
          kind: 'receivable' as const,
          balanceDue,
          daysOverdue: Math.max(0, daysOverdue),
          ageingBucket: classifyAgeingBucket(daysOverdue),
        };
      })
      .filter((r) => r.balanceDue > 0);
  },

  async listPayablesAgeing(asOfDate?: string) {
    const db = getDb();
    const reportDate = asOfDate || new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        id: supplierInvoices.id,
        documentNumber: supplierInvoices.invoiceNumber,
        supplierId: supplierInvoices.supplierId,
        partyName: suppliers.name,
        supplierBillNo: supplierInvoices.supplierBillNo,
        invoiceDate: supplierInvoices.invoiceDate,
        dueDate: supplierInvoices.dueDate,
        totalAmount: supplierInvoices.totalAmount,
        paidAmount: supplierInvoices.paidAmount,
        status: supplierInvoices.status,
        verificationStatus: supplierInvoices.verificationStatus,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(
        and(
          isNull(supplierInvoices.deletedAt),
          sql`${supplierInvoices.status} IN ('pending', 'partially_paid')`,
        ),
      )
      .orderBy(supplierInvoices.dueDate);

    return rows
      .map((r) => {
        const balanceDue = Math.max(0, round2(Number(r.totalAmount) - Number(r.paidAmount)));
        const daysOverdue = daysBetween(r.dueDate, reportDate);
        return {
          ...r,
          kind: 'payable' as const,
          balanceDue,
          daysOverdue: Math.max(0, daysOverdue),
          ageingBucket: classifyAgeingBucket(daysOverdue),
        };
      })
      .filter((r) => r.balanceDue > 0);
  },

  async listFollowUps(partyType: 'customer' | 'supplier') {
    const db = getDb();
    return db
      .select({
        id: financeFollowUps.id,
        partyType: financeFollowUps.partyType,
        customerId: financeFollowUps.customerId,
        customerName: customers.companyName,
        supplierId: financeFollowUps.supplierId,
        supplierName: suppliers.name,
        followUpDate: financeFollowUps.followUpDate,
        nextFollowUpDate: financeFollowUps.nextFollowUpDate,
        priority: financeFollowUps.priority,
        remarks: financeFollowUps.remarks,
        createdAt: financeFollowUps.createdAt,
      })
      .from(financeFollowUps)
      .leftJoin(customers, eq(financeFollowUps.customerId, customers.id))
      .leftJoin(suppliers, eq(financeFollowUps.supplierId, suppliers.id))
      .where(eq(financeFollowUps.partyType, partyType))
      .orderBy(desc(financeFollowUps.followUpDate), desc(financeFollowUps.createdAt))
      .limit(100);
  },

  async createFollowUp(
    input: {
      partyType: 'customer' | 'supplier';
      customerId?: string | null;
      supplierId?: string | null;
      invoiceDocumentId?: string | null;
      supplierInvoiceId?: string | null;
      followUpDate: string;
      nextFollowUpDate?: string | null;
      priority: 'low' | 'normal' | 'high' | 'urgent';
      remarks: string;
    },
    actorUserId: string,
  ) {
    const db = getDb();
    const [created] = await db
      .insert(financeFollowUps)
      .values({
        partyType: input.partyType,
        customerId: input.customerId || null,
        supplierId: input.supplierId || null,
        invoiceDocumentId: input.invoiceDocumentId || null,
        supplierInvoiceId: input.supplierInvoiceId || null,
        followUpDate: input.followUpDate,
        nextFollowUpDate: input.nextFollowUpDate || null,
        priority: input.priority,
        remarks: input.remarks.trim(),
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async getPartyStatement(partyType: 'customer' | 'supplier', partyId: string) {
    const db = getDb();
    if (partyType === 'customer') {
      const [cust] = await db.select().from(customers).where(eq(customers.id, partyId)).limit(1);
      if (!cust) throw new NotFoundError('Customer not found');
      const docs = await db
        .select()
        .from(commercialDocuments)
        .where(
          and(
            eq(commercialDocuments.customerId, partyId),
            eq(commercialDocuments.documentType, 'invoice'),
            isNull(commercialDocuments.deletedAt),
          ),
        )
        .orderBy(commercialDocuments.issueDate);
      const pays = await db
        .select()
        .from(customerPayments)
        .where(and(eq(customerPayments.customerId, partyId), ne(customerPayments.status, 'reversed')))
        .orderBy(customerPayments.paymentDate);

      let running = 0;
      const entries = [
        ...docs.map((d) => ({
          date: d.issueDate,
          ref: d.documentNumber,
          type: 'Sales Invoice',
          debit: Number(d.totalAmount),
          credit: 0,
        })),
        ...pays.map((p) => ({
          date: p.paymentDate,
          ref: p.receiptNumber,
          type: `Payment (${p.paymentMode})`,
          debit: 0,
          credit: Number(p.amount),
        })),
      ].sort((a, b) => a.date.localeCompare(b.date));

      return {
        partyName: cust.companyName,
        partyGstin: cust.gstin,
        entries: entries.map((e) => {
          running = round2(running + e.debit - e.credit);
          return { ...e, balance: running };
        }),
        closingBalance: running,
      };
    }

    const [sup] = await db.select().from(suppliers).where(eq(suppliers.id, partyId)).limit(1);
    if (!sup) throw new NotFoundError('Supplier not found');
    const bills = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.supplierId, partyId), isNull(supplierInvoices.deletedAt)))
      .orderBy(supplierInvoices.invoiceDate);
    const pays = await db
      .select()
      .from(supplierPayments)
      .where(and(eq(supplierPayments.supplierId, partyId), ne(supplierPayments.status, 'reversed')))
      .orderBy(supplierPayments.paymentDate);

    let running = 0;
    const entries = [
      ...bills.map((b) => ({
        date: b.invoiceDate,
        ref: b.invoiceNumber,
        type: 'Supplier Bill',
        debit: 0,
        credit: Number(b.totalAmount),
      })),
      ...pays.map((p) => ({
        date: p.paymentDate,
        ref: p.voucherNumber,
        type: `Payment (${p.paymentMode})`,
        debit: Number(p.amount),
        credit: 0,
      })),
    ].sort((a, b) => a.date.localeCompare(b.date));

    return {
      partyName: sup.name,
      partyGstin: sup.gstin,
      entries: entries.map((e) => {
        running = round2(running + e.credit - e.debit);
        return { ...e, balance: running };
      }),
      closingBalance: running,
    };
  },

  async countOpenExpenseApprovals() {
    const db = getDb();
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(expenses)
      .where(and(isNull(expenses.deletedAt), sql`${expenses.status} IN ('pending', 'pending_approval')`));
    return row?.count ?? 0;
  },
};
