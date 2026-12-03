import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import type {
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CustomerPaymentItem,
  ExpenseCategoryItem,
  ExpenseItem,
  OutstandingItem,
  RecordCustomerPaymentInput,
  RecordSupplierPaymentInput,
  SupplierPaymentItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcBillingSchedules,
  amcContracts,
  commercialDocuments,
  customerPayments,
  customers,
  expenseCategories,
  expenses,
  supplierInvoices,
  supplierPayments,
  suppliers,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export const financeRepository = {
  async listExpenseCategories(): Promise<ExpenseCategoryItem[]> {
    const db = getDb();
    return db
      .select({
        id: expenseCategories.id,
        code: expenseCategories.code,
        name: expenseCategories.name,
        description: expenseCategories.description,
        isActive: expenseCategories.isActive,
      })
      .from(expenseCategories)
      .orderBy(expenseCategories.code);
  },

  async createExpenseCategory(input: CreateExpenseCategoryInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(expenseCategories)
      .values({
        code: input.code,
        name: input.name,
        description: input.description || null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async listExpenses(): Promise<ExpenseItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: expenses.id,
        expenseNumber: expenses.expenseNumber,
        categoryId: expenses.categoryId,
        categoryName: expenseCategories.name,
        expenseDate: expenses.expenseDate,
        vendorName: expenses.vendorName,
        amount: expenses.amount,
        description: expenses.description,
        status: expenses.status,
        amcContractId: expenses.amcContractId,
        amcContractNumber: amcContracts.contractNumber,
        amcVisitId: expenses.amcVisitId,
        taskId: expenses.taskId,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .innerJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .leftJoin(amcContracts, eq(expenses.amcContractId, amcContracts.id))
      .where(isNull(expenses.deletedAt))
      .orderBy(desc(expenses.expenseDate));

    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createExpense(input: CreateExpenseInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(expenses);
      const expenseNumber = `EXP-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(expenses)
        .values({
          expenseNumber,
          categoryId: input.categoryId,
          expenseDate: input.expenseDate,
          vendorName: input.vendorName,
          amount: input.amount.toFixed(2),
          description: input.description,
          amcContractId: input.amcContractId || null,
          amcVisitId: input.amcVisitId || null,
          taskId: input.taskId || null,
          status: 'pending',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async decideExpense(id: string, status: 'approved' | 'rejected', actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Expense not found');
    if (existing.status !== 'pending') {
      throw new ConflictError(`Expense in status '${existing.status}' has already been decided`);
    }

    const [updated] = await db
      .update(expenses)
      .set({
        status,
        approvedBy: actorUserId,
        approvedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(expenses.id, id))
      .returning();
    return updated;
  },

  async listCustomerPayments(): Promise<CustomerPaymentItem[]> {
    const db = getDb();
    return db
      .select({
        id: customerPayments.id,
        receiptNumber: customerPayments.receiptNumber,
        customerName: customers.companyName,
        invoiceNumber: commercialDocuments.documentNumber,
        paymentDate: customerPayments.paymentDate,
        amount: customerPayments.amount,
        paymentMode: customerPayments.paymentMode,
        referenceNo: customerPayments.referenceNo,
      })
      .from(customerPayments)
      .innerJoin(customers, eq(customerPayments.customerId, customers.id))
      .innerJoin(
        commercialDocuments,
        eq(customerPayments.invoiceDocumentId, commercialDocuments.id),
      )
      .orderBy(desc(customerPayments.paymentDate));
  },

  async recordCustomerPayment(input: RecordCustomerPaymentInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(commercialDocuments)
        .where(and(eq(commercialDocuments.id, input.invoiceDocumentId), isNull(commercialDocuments.deletedAt)))
        .limit(1);
      if (!inv) throw new NotFoundError('Customer invoice not found');
      if (inv.documentType !== 'invoice') {
        throw new BadRequestError('Selected document is not an invoice');
      }
      if (inv.status === 'cancelled' || inv.status === 'draft') {
        throw new BadRequestError(`Cannot record payment for invoice in status '${inv.status}'`);
      }

      const due = round2(Number(inv.totalAmount) - Number(inv.paidAmount));
      if (input.amount > due + 0.01) {
        throw new BadRequestError(
          `Payment amount (${input.amount}) exceeds remaining balance (${due.toFixed(2)})`,
        );
      }

      const nextPaid = round2(Number(inv.paidAmount) + input.amount);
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

      const [c] = await tx.select({ count: sql<number>`count(*)::int` }).from(customerPayments);
      const receiptNumber = `RCPT-${String((c?.count ?? 0) + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(customerPayments)
        .values({
          receiptNumber,
          customerId: inv.customerId,
          invoiceDocumentId: inv.id,
          paymentDate: input.paymentDate,
          amount: input.amount.toFixed(2),
          paymentMode: input.paymentMode,
          referenceNo: input.referenceNo || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listSupplierPayments(): Promise<SupplierPaymentItem[]> {
    const db = getDb();
    return db
      .select({
        id: supplierPayments.id,
        voucherNumber: supplierPayments.voucherNumber,
        supplierName: suppliers.name,
        invoiceNumber: supplierInvoices.invoiceNumber,
        paymentDate: supplierPayments.paymentDate,
        amount: supplierPayments.amount,
        paymentMode: supplierPayments.paymentMode,
        referenceNo: supplierPayments.referenceNo,
      })
      .from(supplierPayments)
      .innerJoin(suppliers, eq(supplierPayments.supplierId, suppliers.id))
      .innerJoin(supplierInvoices, eq(supplierPayments.supplierInvoiceId, supplierInvoices.id))
      .orderBy(desc(supplierPayments.paymentDate));
  },

  async recordSupplierPayment(input: RecordSupplierPaymentInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(supplierInvoices)
        .where(and(eq(supplierInvoices.id, input.supplierInvoiceId), isNull(supplierInvoices.deletedAt)))
        .for('update')
        .limit(1);
      if (!inv) throw new NotFoundError('Supplier invoice not found');

      const due = round2(Number(inv.totalAmount) - Number(inv.paidAmount));
      if (input.amount > due + 0.01) {
        throw new BadRequestError(
          `Payment amount (${input.amount}) exceeds supplier balance due (${due.toFixed(2)})`,
        );
      }

      const nextPaid = round2(Number(inv.paidAmount) + input.amount);
      const nextStatus = nextPaid >= Number(inv.totalAmount) - 0.01 ? 'paid' : 'partially_paid';

      await tx
        .update(supplierInvoices)
        .set({
          paidAmount: nextPaid.toFixed(2),
          status: nextStatus,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(supplierInvoices.id, inv.id));

      await tx.execute(sql`SELECT pg_advisory_xact_lock(73021)`);
      const maxRes = await tx.execute(
        sql`SELECT COALESCE(MAX(NULLIF(regexp_replace(voucher_number, '^.*-', ''), '')::int), 0) AS max_seq FROM supplier_payments WHERE voucher_number LIKE 'SPAY-%'`,
      );
      const maxSeq = Number((maxRes as { rows?: Array<{ max_seq?: number | string }> }).rows?.[0]?.max_seq ?? 0);
      const voucherNumber = `SPAY-${String(maxSeq + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(supplierPayments)
        .values({
          voucherNumber,
          supplierId: inv.supplierId,
          supplierInvoiceId: inv.id,
          paymentDate: input.paymentDate,
          amount: input.amount.toFixed(2),
          paymentMode: input.paymentMode,
          referenceNo: input.referenceNo || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listOutstanding(): Promise<OutstandingItem[]> {
    const db = getDb();
    const receivables = await db
      .select({
        id: commercialDocuments.id,
        documentNumber: commercialDocuments.documentNumber,
        partyName: customers.companyName,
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
          sql`${commercialDocuments.status} IN ('issued', 'partially_paid')`,
        ),
      );

    const payables = await db
      .select({
        id: supplierInvoices.id,
        documentNumber: supplierInvoices.invoiceNumber,
        partyName: suppliers.name,
        dueDate: supplierInvoices.dueDate,
        totalAmount: supplierInvoices.totalAmount,
        paidAmount: supplierInvoices.paidAmount,
        status: supplierInvoices.status,
      })
      .from(supplierInvoices)
      .innerJoin(suppliers, eq(supplierInvoices.supplierId, suppliers.id))
      .where(
        and(
          isNull(supplierInvoices.deletedAt),
          sql`${supplierInvoices.status} IN ('pending', 'partially_paid')`,
        ),
      );

    return [
      ...receivables.map((r) => ({
        ...r,
        kind: 'receivable' as const,
        balanceDue: Math.max(0, round2(Number(r.totalAmount) - Number(r.paidAmount))),
      })),
      ...payables.map((p) => ({
        ...p,
        kind: 'payable' as const,
        balanceDue: Math.max(0, round2(Number(p.totalAmount) - Number(p.paidAmount))),
      })),
    ];
  },
};
