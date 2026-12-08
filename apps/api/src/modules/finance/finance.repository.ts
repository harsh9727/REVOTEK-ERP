import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CustomerPaymentItem,
  ExpenseCategoryItem,
  ExpenseItem,
  FinanceListQuery,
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
  departments,
  employees,
  expenseCategories,
  expenses,
  financeApprovalRequests,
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

export interface ExpenseAccessFilter {
  userId: string;
  fullAccess: boolean;
  ownEmployeeId: string | null;
  managedDepartmentIds: string[];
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

  async listExpenses(accessFilter?: ExpenseAccessFilter): Promise<ExpenseItem[]> {
    const result = await this.listExpensesPaginated(
      { page: 1, pageSize: 200, sortOrder: 'desc' },
      accessFilter,
    );
    return result.items;
  },

  async listExpensesPaginated(
    query: FinanceListQuery,
    accessFilter?: ExpenseAccessFilter,
  ): Promise<{ items: ExpenseItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(expenses.deletedAt)];

    if (accessFilter && !accessFilter.fullAccess) {
      const accessOr: SQL[] = [eq(expenses.createdBy, accessFilter.userId)];
      if (accessFilter.ownEmployeeId) {
        accessOr.push(eq(expenses.employeeId, accessFilter.ownEmployeeId));
      }
      if (accessFilter.managedDepartmentIds.length > 0) {
        accessOr.push(inArray(expenses.departmentId, accessFilter.managedDepartmentIds));
      }
      conds.push(or(...accessOr)!);
    }

    if (query.status && query.status !== 'all') {
      conds.push(sql`${expenses.status}::text = ${query.status}`);
    }
    if (query.categoryId) conds.push(eq(expenses.categoryId, query.categoryId));
    if (query.departmentId) conds.push(eq(expenses.departmentId, query.departmentId));
    if (query.customerId) conds.push(eq(expenses.customerId, query.customerId));
    if (query.supplierId) conds.push(eq(expenses.supplierId, query.supplierId));
    if (query.fromDate) conds.push(gte(expenses.expenseDate, query.fromDate));
    if (query.toDate) conds.push(lte(expenses.expenseDate, query.toDate));
    if (query.minAmount !== undefined) {
      conds.push(sql`COALESCE(NULLIF(${expenses.totalAmount}, 0), ${expenses.amount}) >= ${query.minAmount}`);
    }
    if (query.maxAmount !== undefined) {
      conds.push(sql`COALESCE(NULLIF(${expenses.totalAmount}, 0), ${expenses.amount}) <= ${query.maxAmount}`);
    }
    if (query.search) {
      const term = `%${query.search}%`;
      conds.push(
        or(
          ilike(expenses.expenseNumber, term),
          ilike(expenses.vendorName, term),
          ilike(expenses.description, term),
          ilike(expenses.billNumber, term),
        )!,
      );
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(expenses)
      .where(whereClause);

    const sortDir = query.sortOrder === 'asc' ? asc : desc;
    const orderByCol =
      query.sortBy === 'amount'
        ? sortDir(expenses.amount)
        : query.sortBy === 'expenseNumber'
          ? sortDir(expenses.expenseNumber)
          : sortDir(expenses.expenseDate);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    const rows = await db
      .select({
        id: expenses.id,
        expenseNumber: expenses.expenseNumber,
        categoryId: expenses.categoryId,
        categoryName: expenseCategories.name,
        subcategory: expenses.subcategory,
        expenseType: expenses.expenseType,
        expenseDate: expenses.expenseDate,
        vendorName: expenses.vendorName,
        amount: expenses.amount,
        discountAmount: expenses.discountAmount,
        gstAmount: expenses.gstAmount,
        totalAmount: expenses.totalAmount,
        billNumber: expenses.billNumber,
        duplicateFlag: expenses.duplicateFlag,
        paymentMode: expenses.paymentMode,
        description: expenses.description,
        status: expenses.status,
        amcContractId: expenses.amcContractId,
        amcContractNumber: amcContracts.contractNumber,
        amcVisitId: expenses.amcVisitId,
        taskId: expenses.taskId,
        employeeName: employees.fullName,
        departmentName: departments.name,
        supplierName: suppliers.name,
        attachmentMediaId: expenses.attachmentMediaId,
        createdAt: expenses.createdAt,
      })
      .from(expenses)
      .innerJoin(expenseCategories, eq(expenses.categoryId, expenseCategories.id))
      .leftJoin(amcContracts, eq(expenses.amcContractId, amcContracts.id))
      .leftJoin(employees, eq(expenses.employeeId, employees.id))
      .leftJoin(departments, eq(expenses.departmentId, departments.id))
      .leftJoin(suppliers, eq(expenses.supplierId, suppliers.id))
      .where(whereClause)
      .orderBy(orderByCol, desc(expenses.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      totalItems: countRow?.count ?? 0,
      items: rows.map((r) => ({
        ...r,
        expenseType: r.expenseType as ExpenseItem['expenseType'],
        totalAmount: Number(r.totalAmount) > 0 ? r.totalAmount : r.amount,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async createExpense(input: CreateExpenseInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const expenseNumber = await generateNextFinanceSequenceNumber(
        tx,
        'expenses',
        'expense_number',
        settings.expensePrefix,
        73011,
      );

      const basePaise = toPaise(input.amount);
      const discountPaise = Math.min(basePaise, toPaise(input.discountAmount ?? 0));
      const taxableAmount = fromPaise(basePaise - discountPaise);
      const gst = splitGstAmount(taxableAmount, input.gstRatePercent ?? 0, false);

      // Duplicate bill detection (same vendor + non-empty billNumber not cancelled/rejected)
      let duplicateFlag = false;
      const trimmedBill = input.billNumber?.trim();
      if (trimmedBill) {
        const [dup] = await tx
          .select({ id: expenses.id })
          .from(expenses)
          .where(
            and(
              isNull(expenses.deletedAt),
              ilike(expenses.vendorName, input.vendorName.trim()),
              ilike(expenses.billNumber, trimmedBill),
              ne(expenses.status, 'cancelled'),
              ne(expenses.status, 'rejected'),
            ),
          )
          .limit(1);
        duplicateFlag = Boolean(dup);
      }

      const initialStatus = input.submitForApproval === false ? 'draft' : 'pending';

      const [created] = await tx
        .insert(expenses)
        .values({
          expenseNumber,
          categoryId: input.categoryId,
          subcategory: input.subcategory?.trim() || null,
          expenseType: input.expenseType ?? 'standard',
          expenseDate: input.expenseDate,
          vendorName: input.vendorName,
          amount: input.amount.toFixed(2),
          discountAmount: fromPaise(discountPaise).toFixed(2),
          taxableAmount: taxableAmount.toFixed(2),
          gstRatePercent: (input.gstRatePercent ?? 0).toFixed(2),
          gstAmount: gst.gstAmount.toFixed(2),
          cgstAmount: gst.cgstAmount.toFixed(2),
          sgstAmount: gst.sgstAmount.toFixed(2),
          igstAmount: gst.igstAmount.toFixed(2),
          totalAmount: gst.totalAmount.toFixed(2),
          billNumber: trimmedBill || null,
          duplicateFlag,
          paymentMode: input.paymentMode ?? null,
          accountId: input.accountId || null,
          employeeId: input.employeeId || null,
          departmentId: input.departmentId || null,
          supplierId: input.supplierId || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          projectCode: input.projectCode?.trim() || null,
          attachmentMediaId: input.attachmentMediaId || null,
          description: input.description,
          amcContractId: input.amcContractId || null,
          amcVisitId: input.amcVisitId || null,
          taskId: input.taskId || null,
          status: initialStatus,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (created && initialStatus === 'pending' && settings.requireApprovalForExpenses) {
        const approverRole =
          gst.totalAmount >= settings.level2ApprovalLimit
            ? 'ceo_super_admin'
            : gst.totalAmount >= settings.level1ApprovalLimit
              ? 'finance_manager'
              : 'department_manager';
        await tx.insert(financeApprovalRequests).values({
          entityType: 'expense',
          entityId: created.id,
          referenceNumber: created.expenseNumber,
          stageLevel: 1,
          approverRoleCode: approverRole,
          amount: gst.totalAmount.toFixed(2),
          decision: 'pending',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return created;
    });
  },

  async submitExpense(id: string, actorUserId: string, accessFilter?: ExpenseAccessFilter) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(expenses)
        .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Expense not found');
      if (accessFilter && !accessFilter.fullAccess) {
        const isCreator = existing.createdBy === accessFilter.userId;
        const isEmployeeOwner = Boolean(
          accessFilter.ownEmployeeId && existing.employeeId === accessFilter.ownEmployeeId,
        );
        if (!isCreator && !isEmployeeOwner) {
          throw new ForbiddenError('You can only submit your own expenses.');
        }
      }
      if (existing.status !== 'draft') {
        throw new ConflictError(`Only draft expenses can be submitted (current: '${existing.status}')`);
      }
      const [updated] = await tx
        .update(expenses)
        .set({
          status: 'pending_approval',
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(expenses.id, id))
        .returning();

      const totalVal = Number(existing.totalAmount) > 0 ? Number(existing.totalAmount) : Number(existing.amount);
      const approverRole =
        totalVal >= settings.level2ApprovalLimit
          ? 'ceo_super_admin'
          : totalVal >= settings.level1ApprovalLimit
            ? 'finance_manager'
            : 'department_manager';

      await tx.insert(financeApprovalRequests).values({
        entityType: 'expense',
        entityId: id,
        referenceNumber: existing.expenseNumber,
        stageLevel: 1,
        approverRoleCode: approverRole,
        amount: totalVal.toFixed(2),
        decision: 'pending',
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      return updated;
    });
  },

  async decideExpense(
    id: string,
    status: 'approved' | 'rejected',
    actorUserId: string,
    comments?: string,
  ) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(expenses)
        .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Expense not found');
      if (!['pending', 'pending_approval', 'submitted'].includes(existing.status)) {
        throw new ConflictError(`Expense in status '${existing.status}' has already been decided`);
      }
      if (!settings.allowSelfApproval && existing.createdBy && existing.createdBy === actorUserId) {
        throw new ForbiddenError('Self-approval of expenses is disabled in Finance Settings.');
      }

      const [updated] = await tx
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

      await tx
        .update(financeApprovalRequests)
        .set({
          decision: status,
          comments: comments?.trim() || null,
          decidedBy: actorUserId,
          decidedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(financeApprovalRequests.entityType, 'expense'),
            eq(financeApprovalRequests.entityId, id),
            eq(financeApprovalRequests.decision, 'pending'),
          ),
        );

      return updated;
    });
  },

  async cancelExpense(id: string, reason: string, actorUserId: string) {
    if (!reason || reason.trim().length < 3) {
      throw new BadRequestError('Cancellation reason is required (min 3 characters)');
    }
    const db = getDb();
    const [existing] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Expense not found');
    if (existing.status === 'cancelled' || existing.status === 'fully_paid') {
      throw new ConflictError(`Cannot cancel expense in status '${existing.status}'`);
    }

    const [updated] = await db
      .update(expenses)
      .set({
        status: 'cancelled',
        cancellationReason: reason.trim(),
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
        invoiceNumber: sql<string>`COALESCE(${commercialDocuments.documentNumber}, 'ADVANCE')`,
        paymentDate: customerPayments.paymentDate,
        amount: customerPayments.amount,
        allocatedAmount: customerPayments.allocatedAmount,
        unallocatedAmount: customerPayments.unallocatedAmount,
        paymentMode: customerPayments.paymentMode,
        status: customerPayments.status,
        referenceNo: customerPayments.referenceNo,
      })
      .from(customerPayments)
      .innerJoin(customers, eq(customerPayments.customerId, customers.id))
      .leftJoin(
        commercialDocuments,
        eq(customerPayments.invoiceDocumentId, commercialDocuments.id),
      )
      .orderBy(desc(customerPayments.paymentDate));
  },

  async recordCustomerPayment(input: RecordCustomerPaymentInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(commercialDocuments)
        .where(
          and(
            eq(commercialDocuments.id, input.invoiceDocumentId),
            isNull(commercialDocuments.deletedAt),
          ),
        )
        .for('update')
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

      const receiptNumber = await generateNextFinanceSequenceNumber(
        tx,
        'customer_payments',
        'receipt_number',
        settings.receiptPrefix,
        73015,
      );

      const [created] = await tx
        .insert(customerPayments)
        .values({
          receiptNumber,
          customerId: inv.customerId,
          invoiceDocumentId: inv.id,
          paymentDate: input.paymentDate,
          amount: input.amount.toFixed(2),
          allocatedAmount: input.amount.toFixed(2),
          unallocatedAmount: '0.00',
          bankCharges: (input.bankCharges ?? 0).toFixed(2),
          paymentMode: input.paymentMode,
          accountId: input.accountId || null,
          status: 'fully_allocated',
          referenceNo: input.referenceNo || null,
          proofMediaId: input.proofMediaId || null,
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
        invoiceNumber: sql<string>`COALESCE(${supplierInvoices.invoiceNumber}, 'ADVANCE')`,
        paymentDate: supplierPayments.paymentDate,
        amount: supplierPayments.amount,
        allocatedAmount: supplierPayments.allocatedAmount,
        unallocatedAmount: supplierPayments.unallocatedAmount,
        paymentMode: supplierPayments.paymentMode,
        status: supplierPayments.status,
        referenceNo: supplierPayments.referenceNo,
      })
      .from(supplierPayments)
      .innerJoin(suppliers, eq(supplierPayments.supplierId, suppliers.id))
      .leftJoin(supplierInvoices, eq(supplierPayments.supplierInvoiceId, supplierInvoices.id))
      .orderBy(desc(supplierPayments.paymentDate));
  },

  async recordSupplierPayment(input: RecordSupplierPaymentInput, actorUserId: string) {
    const settings = await ensureFinanceSeedDefaults();
    const db = getDb();
    return db.transaction(async (tx) => {
      const [inv] = await tx
        .select()
        .from(supplierInvoices)
        .where(
          and(
            eq(supplierInvoices.id, input.supplierInvoiceId),
            isNull(supplierInvoices.deletedAt),
          ),
        )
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

      const voucherNumber = await generateNextFinanceSequenceNumber(
        tx,
        'supplier_payments',
        'voucher_number',
        settings.paymentVoucherPrefix,
        73021,
      );

      const [created] = await tx
        .insert(supplierPayments)
        .values({
          voucherNumber,
          supplierId: inv.supplierId,
          supplierInvoiceId: inv.id,
          paymentDate: input.paymentDate,
          amount: input.amount.toFixed(2),
          allocatedAmount: input.amount.toFixed(2),
          unallocatedAmount: '0.00',
          paymentMode: input.paymentMode,
          accountId: input.accountId || null,
          status: 'confirmed',
          referenceNo: input.referenceNo || null,
          proofMediaId: input.proofMediaId || null,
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
          sql`${commercialDocuments.status} IN ('approved', 'issued', 'sent', 'viewed', 'partially_paid')`,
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
