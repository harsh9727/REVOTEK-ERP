import type {
  CreateAccountTransferInput,
  CreateCreditDebitNoteInput,
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CreateFinanceAccountInput,
  CreateFinanceBudgetInput,
  CreateIncomeInput,
  CreateJournalEntryInput,
  CreateRecurringTemplateInput,
  CreateSalesInvoiceInput,
  FinanceDashboardQuery,
  FinanceListQuery,
  FinanceReportQuery,
  PaymentMode,
  RecordCustomerPaymentInput,
  RecordSupplierPaymentInput,
  UpdateFinanceSettingsInput,
} from '@revotek/shared';
import type { AuthContext } from '../auth/auth.context.js';
import { hrScopeRepository } from '../hr/hr.scope.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { financeAccountingRepository } from './finance-accounting.repository.js';
import { financeAnalyticsRepository } from './finance-analytics.repository.js';
import { financeInvoicesRepository } from './finance-invoices.repository.js';
import { financeOpsRepository } from './finance-ops.repository.js';
import { financePlanningRepository } from './finance-planning.repository.js';
import { ensureFinanceSeedDefaults, updateFinanceSettings } from './finance-seed.helper.js';
import { financeRepository, type ExpenseAccessFilter } from './finance.repository.js';
import { resolveFinanceScope } from './finance.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

async function resolveExpenseAccessFilter(auth?: AuthContext): Promise<ExpenseAccessFilter | undefined> {
  if (!auth) return undefined;
  const scope = resolveFinanceScope(auth);
  if (scope.hasFullExpenseRead) {
    return {
      userId: auth.user.id,
      fullAccess: true,
      ownEmployeeId: null,
      managedDepartmentIds: [],
    };
  }
  const empScope = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
  return {
    userId: auth.user.id,
    fullAccess: false,
    ownEmployeeId: empScope.ownEmployeeId,
    managedDepartmentIds: empScope.managedDepartmentIds,
  };
}

export const financeService = {
  getDashboard: (query: FinanceDashboardQuery) =>
    financeAnalyticsRepository.getDashboardSummary(query),

  getSettings: () => ensureFinanceSeedDefaults(),

  async updateSettings(input: UpdateFinanceSettingsInput, meta: ActorMeta) {
    const beforeData = await ensureFinanceSeedDefaults();
    const updated = await updateFinanceSettings(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.settings_update',
      entityType: 'finance_settings',
      entityId: 'default',
      beforeData,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listExpenseCategories: () => financeRepository.listExpenseCategories(),
  createExpenseCategory: (input: CreateExpenseCategoryInput, meta: ActorMeta) =>
    financeRepository.createExpenseCategory(input, meta.actorUserId),

  async listExpenses(auth?: AuthContext) {
    const accessFilter = await resolveExpenseAccessFilter(auth);
    return financeRepository.listExpenses(accessFilter);
  },
  async listExpensesPaginated(query: FinanceListQuery, auth?: AuthContext) {
    const accessFilter = await resolveExpenseAccessFilter(auth);
    return financeRepository.listExpensesPaginated(query, accessFilter);
  },
  async listMyExpenses(query: FinanceListQuery, auth: AuthContext) {
    const empScope = await hrScopeRepository.findUserEmployeeScope(auth.user.id);
    const accessFilter: ExpenseAccessFilter = {
      userId: auth.user.id,
      fullAccess: false,
      ownEmployeeId: empScope.ownEmployeeId,
      managedDepartmentIds: [],
    };
    return financeRepository.listExpensesPaginated(query, accessFilter);
  },
  async createExpense(input: CreateExpenseInput, meta: ActorMeta) {
    const created = await financeRepository.createExpense(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.expense_create',
      entityType: 'expense',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async submitExpense(id: string, meta: ActorMeta, auth?: AuthContext) {
    const accessFilter = await resolveExpenseAccessFilter(auth);
    const updated = await financeRepository.submitExpense(id, meta.actorUserId, accessFilter);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.expense_submit',
      entityType: 'expense',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async decideExpense(
    id: string,
    status: 'approved' | 'rejected',
    meta: ActorMeta,
    comments?: string,
  ) {
    const updated = await financeRepository.decideExpense(id, status, meta.actorUserId, comments);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `finance.expense_${status}`,
      entityType: 'expense',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'finance',
      eventType: `finance.expense_${status}`,
      priority: status === 'rejected' ? 'high' : 'normal',
      title: `Expense ${status.toUpperCase()}: ${updated?.expenseNumber ?? id.slice(0, 8)}`,
      message: `Expense ${updated?.expenseNumber ?? ''} status updated to ${status}.`,
      actionPath: '/finance/expenses',
      relatedEntityType: 'expense',
      relatedEntityId: id,
      requiredPermission: 'expenses.read',
      recipients: { roleCodes: ['finance_manager', 'accountant'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return updated;
  },

  async cancelExpense(id: string, reason: string, meta: ActorMeta) {
    const updated = await financeRepository.cancelExpense(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.expense_cancel',
      entityType: 'expense',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listIncomes: (query: FinanceListQuery) => financeOpsRepository.listIncomes(query),
  async createIncome(input: CreateIncomeInput, meta: ActorMeta) {
    const created = await financeOpsRepository.createIncome(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.income_create',
      entityType: 'finance_income',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async updateDraftIncome(id: string, input: Partial<CreateIncomeInput>, meta: ActorMeta) {
    const updated = await financeOpsRepository.updateDraftIncome(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.income_update',
      entityType: 'finance_income',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async submitIncome(id: string, meta: ActorMeta) {
    const updated = await financeOpsRepository.submitIncome(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.income_submit',
      entityType: 'finance_income',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async decideIncome(
    id: string,
    decision: 'approved' | 'rejected' | 'fully_received',
    comments: string | undefined,
    meta: ActorMeta,
  ) {
    const updated = await financeOpsRepository.decideIncome(id, decision, comments, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `finance.income_${decision}`,
      entityType: 'finance_income',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async cancelIncome(id: string, reason: string, meta: ActorMeta) {
    const updated = await financeOpsRepository.cancelIncome(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.income_cancel',
      entityType: 'finance_income',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listApprovals: (decision?: string) => financeOpsRepository.listApprovalRequests(decision),

  // Sales Invoices (Phase 3)
  listSalesInvoices: (query: FinanceListQuery) => financeInvoicesRepository.listSalesInvoices(query),
  getSalesInvoiceDetail: (id: string) => financeInvoicesRepository.getSalesInvoiceDetail(id),
  async createSalesInvoice(input: CreateSalesInvoiceInput, meta: ActorMeta) {
    const created = await financeInvoicesRepository.createSalesInvoice(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.sales_invoice_create',
      entityType: 'commercial_document',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async reviseSalesInvoice(id: string, input: CreateSalesInvoiceInput, meta: ActorMeta) {
    const revised = await financeInvoicesRepository.reviseSalesInvoice(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.sales_invoice_revise',
      entityType: 'commercial_document',
      entityId: revised?.id ?? null,
      afterData: revised,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return revised;
  },
  async transitionSalesInvoice(id: string, target: 'approved' | 'issued' | 'sent', meta: ActorMeta) {
    const updated = await financeInvoicesRepository.transitionSalesInvoice(id, target, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `finance.sales_invoice_${target}`,
      entityType: 'commercial_document',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async cancelSalesInvoice(id: string, reason: string, meta: ActorMeta) {
    const updated = await financeInvoicesRepository.cancelSalesInvoice(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.sales_invoice_cancel',
      entityType: 'commercial_document',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  sendSalesInvoiceEmail: (id: string, toEmail?: string) =>
    financeInvoicesRepository.sendInvoiceEmail(id, toEmail),
  renderSalesInvoicePdf: (id: string) => financeInvoicesRepository.renderSalesInvoicePdf(id),

  // Customer & Supplier Payments, AR/AP (Phases 4-5)
  listCustomerPayments: () => financeRepository.listCustomerPayments(),
  async recordCustomerPayment(input: RecordCustomerPaymentInput, meta: ActorMeta) {
    const created = await financeRepository.recordCustomerPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.customer_payment',
      entityType: 'customer_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    void dispatchDomainEvent({
      module: 'finance',
      eventType: 'finance.customer_payment_received',
      priority: 'normal',
      title: `Customer Payment Received: INR ${Number(input.amount).toFixed(2)}`,
      message: `Receipt ${created?.receiptNumber ?? ''} recorded (${input.paymentMode}).`,
      actionPath: '/finance/payments',
      relatedEntityType: 'customer_payment',
      relatedEntityId: created?.id ?? null,
      requiredPermission: 'payments.read',
      recipients: { roleCodes: ['finance_manager', 'accountant'] },
      createdByUserId: meta.actorUserId,
    }).catch(() => {});
    return created;
  },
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
    meta: ActorMeta,
  ) {
    const created = await financeOpsRepository.recordMultiCustomerPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.customer_payment_multi',
      entityType: 'customer_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async reverseCustomerPayment(id: string, reason: string, meta: ActorMeta) {
    const updated = await financeOpsRepository.reverseCustomerPayment(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.customer_payment_reverse',
      entityType: 'customer_payment',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  listSupplierPayments: () => financeRepository.listSupplierPayments(),
  async recordSupplierPayment(input: RecordSupplierPaymentInput, meta: ActorMeta) {
    const created = await financeRepository.recordSupplierPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.supplier_payment',
      entityType: 'supplier_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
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
    meta: ActorMeta,
  ) {
    const created = await financeOpsRepository.recordMultiSupplierPayment(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.supplier_payment_multi',
      entityType: 'supplier_payment',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  listOutstanding: () => financeRepository.listOutstanding(),
  listReceivablesAgeing: (asOfDate?: string) => financeOpsRepository.listReceivablesAgeing(asOfDate),
  listPayablesAgeing: (asOfDate?: string) => financeOpsRepository.listPayablesAgeing(asOfDate),
  listFollowUps: (partyType: 'customer' | 'supplier') => financeOpsRepository.listFollowUps(partyType),
  createFollowUp: (
    input: Parameters<typeof financeOpsRepository.createFollowUp>[0],
    meta: ActorMeta,
  ) => financeOpsRepository.createFollowUp(input, meta.actorUserId),
  getPartyStatement: (partyType: 'customer' | 'supplier', partyId: string) =>
    financeOpsRepository.getPartyStatement(partyType, partyId),

  // Cash & Bank + Double-Entry GL (Phases 6-7)
  listAccountGroups: () => financeAccountingRepository.listAccountGroups(),
  listAccounts: (revealBankDetails: boolean) =>
    financeAccountingRepository.listAccounts(revealBankDetails),
  async createAccount(input: CreateFinanceAccountInput, meta: ActorMeta) {
    const created = await financeAccountingRepository.createAccount(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.account_create',
      entityType: 'finance_account',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async createInternalTransfer(input: CreateAccountTransferInput, meta: ActorMeta) {
    const created = await financeAccountingRepository.createInternalTransfer(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.contra_transfer',
      entityType: 'finance_journal_entry',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  listJournalEntries: (status?: string) => financeAccountingRepository.listJournalEntries(status),
  async createJournalEntry(
    input: CreateJournalEntryInput,
    meta: ActorMeta,
    idempotencyKey?: string,
  ) {
    const created = await financeAccountingRepository.createJournalEntry(
      input,
      meta.actorUserId,
      idempotencyKey,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.journal_create',
      entityType: 'finance_journal_entry',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
  async postJournalEntry(id: string, meta: ActorMeta) {
    const updated = await financeAccountingRepository.postJournalEntry(id, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.journal_post',
      entityType: 'finance_journal_entry',
      entityId: id,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
  async reverseJournalEntry(id: string, reason: string, meta: ActorMeta) {
    const rev = await financeAccountingRepository.reverseJournalEntry(id, reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'finance.journal_reverse',
      entityType: 'finance_journal_entry',
      entityId: rev?.id ?? id,
      afterData: rev,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return rev;
  },
  getTrialBalance: (fromDate?: string, toDate?: string) =>
    financeAccountingRepository.getTrialBalance(fromDate, toDate),
  getAccountLedger: (accountId: string, fromDate?: string, toDate?: string) =>
    financeAccountingRepository.getAccountLedger(accountId, fromDate, toDate),
  listReconciliations: () => financeAccountingRepository.listReconciliations(),
  createBankReconciliation: (
    input: Parameters<typeof financeAccountingRepository.createBankReconciliation>[0],
    meta: ActorMeta,
  ) => financeAccountingRepository.createBankReconciliation(input, meta.actorUserId),
  getReconciliationLines: (id: string) => financeAccountingRepository.getReconciliationLines(id),
  matchReconciliationLine: (lineId: string, journalId: string | null, meta: ActorMeta) =>
    financeAccountingRepository.matchReconciliationLine(lineId, journalId, meta.actorUserId),

  // GST, Notes, Budgets, Recurring, Payroll & Reports (Phases 8-10)
  listTaxRates: () => financePlanningRepository.listTaxRates(),
  createTaxRate: (
    input: Parameters<typeof financePlanningRepository.createTaxRate>[0],
    meta: ActorMeta,
  ) => financePlanningRepository.createTaxRate(input, meta.actorUserId),
  getGstSummary: (fromDate?: string, toDate?: string) =>
    financeAnalyticsRepository.getGstSummary(fromDate, toDate),
  listCreditDebitNotes: (noteType?: string) =>
    financePlanningRepository.listCreditDebitNotes(noteType),
  createCreditDebitNote: (input: CreateCreditDebitNoteInput, meta: ActorMeta) =>
    financePlanningRepository.createCreditDebitNote(input, meta.actorUserId),
  decideOrApplyCreditDebitNote: (
    id: string,
    action: 'approved' | 'applied' | 'cancelled',
    meta: ActorMeta,
  ) => financePlanningRepository.decideOrApplyCreditDebitNote(id, action, meta.actorUserId),
  listBudgets: () => financePlanningRepository.listBudgets(),
  createBudget: (input: CreateFinanceBudgetInput, meta: ActorMeta) =>
    financePlanningRepository.createBudget(input, meta.actorUserId),
  reviseOrApproveBudget: (
    id: string,
    payload: Parameters<typeof financePlanningRepository.reviseOrApproveBudget>[1],
    meta: ActorMeta,
  ) => financePlanningRepository.reviseOrApproveBudget(id, payload, meta.actorUserId),
  listRecurringTemplates: () => financePlanningRepository.listRecurringTemplates(),
  createRecurringTemplate: (input: CreateRecurringTemplateInput, meta: ActorMeta) =>
    financePlanningRepository.createRecurringTemplate(input, meta.actorUserId),
  toggleRecurringPause: (id: string, isPaused: boolean, meta: ActorMeta) =>
    financePlanningRepository.toggleRecurringPause(id, isPaused, meta.actorUserId),
  runDueRecurringTemplates: (meta: ActorMeta) =>
    financePlanningRepository.runDueRecurringTemplates(meta.actorUserId),
  getPayrollFinanceSummary: () => financePlanningRepository.getPayrollFinanceSummary(),
  postPayrollJournal: (runId: string, meta: ActorMeta) =>
    financePlanningRepository.postPayrollJournal(runId, meta.actorUserId),
  getFinancialReport: (query: FinanceReportQuery) =>
    financeAnalyticsRepository.getFinancialReport(query),
};
