import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  actionBudgetController,
  cancelExpenseController,
  cancelIncomeController,
  cancelSalesInvoiceController,
  createAccountController,
  createBankReconciliationController,
  createBudgetController,
  createCreditDebitNoteController,
  createExpenseCategoryController,
  createExpenseController,
  createFollowUpController,
  createIncomeController,
  createInternalTransferController,
  createJournalEntryController,
  createRecurringTemplateController,
  createSalesInvoiceController,
  createTaxRateController,
  decideCreditDebitNoteController,
  decideExpenseController,
  decideIncomeController,
  downloadSalesInvoicePdfController,
  getAccountLedgerController,
  getFinanceDashboardController,
  getFinanceSettingsController,
  getFinancialReportController,
  getGstSummaryController,
  getPartyStatementController,
  getPayrollFinanceSummaryController,
  getReconciliationLinesController,
  getSalesInvoiceDetailController,
  getTrialBalanceController,
  listAccountGroupsController,
  listAccountsController,
  listBudgetsController,
  listCreditDebitNotesController,
  listCustomerPaymentsController,
  listExpenseCategoriesController,
  listExpensesController,
  listExpensesPaginatedController,
  listMyExpensesController,
  listFinanceApprovalsController,
  listFollowUpsController,
  listIncomesController,
  listJournalEntriesController,
  listOutstandingController,
  listPayablesAgeingController,
  listReceivablesAgeingController,
  listReconciliationsController,
  listRecurringTemplatesController,
  listSalesInvoicesController,
  listSupplierPaymentsController,
  listTaxRatesController,
  matchReconciliationLineController,
  postJournalEntryController,
  postPayrollJournalController,
  recordCustomerPaymentController,
  recordMultiCustomerPaymentController,
  recordMultiSupplierPaymentController,
  recordSupplierPaymentController,
  reverseCustomerPaymentController,
  reverseJournalEntryController,
  reviseSalesInvoiceController,
  runDueRecurringTemplatesController,
  sendSalesInvoiceEmailController,
  submitExpenseController,
  submitIncomeController,
  toggleRecurringPauseController,
  transitionSalesInvoiceController,
  updateDraftIncomeController,
  updateFinanceSettingsController,
} from './finance.controller.js';

export function createFinanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard & Settings
  router.get(
    '/dashboard',
    requireAnyPermission(['finance.dashboard.view', 'finance.read']),
    getFinanceDashboardController,
  );
  router.get(
    '/settings',
    requireAnyPermission(['finance.settings.manage', 'finance.read']),
    getFinanceSettingsController,
  );
  router.patch(
    '/settings',
    requireAnyPermission(['finance.settings.manage', 'expenses.approve']),
    updateFinanceSettingsController,
  );

  // Expenses & Categories
  router.get('/expense-categories', requirePermission('expenses.read'), listExpenseCategoriesController);
  router.post('/expense-categories', requirePermission('expenses.approve'), createExpenseCategoryController);
  router.get('/expenses', requirePermission('expenses.read'), listExpensesController);
  router.get('/expenses/my', listMyExpensesController);
  router.get('/expenses/paginated', requirePermission('expenses.read'), listExpensesPaginatedController);
  router.post(
    '/expenses',
    requireAnyPermission(['expenses.approve', 'finance.expense.submit']),
    createExpenseController,
  );
  router.patch(
    '/expenses/:id/submit',
    requireAnyPermission(['expenses.approve', 'finance.expense.submit']),
    submitExpenseController,
  );
  router.patch(
    '/expenses/:id/decision',
    requireAnyPermission(['expenses.approve', 'finance.approval.decide']),
    decideExpenseController,
  );
  router.patch(
    '/expenses/:id/cancel',
    requireAnyPermission(['expenses.approve', 'finance.approval.decide']),
    cancelExpenseController,
  );

  // Income Management
  router.get('/income', requireAnyPermission(['finance.income.read', 'finance.read']), listIncomesController);
  router.post('/income', requireAnyPermission(['finance.income.manage', 'expenses.approve']), createIncomeController);
  router.patch('/income/:id', requireAnyPermission(['finance.income.manage', 'expenses.approve']), updateDraftIncomeController);
  router.patch('/income/:id/submit', requireAnyPermission(['finance.income.manage', 'expenses.approve']), submitIncomeController);
  router.patch('/income/:id/decision', requireAnyPermission(['finance.approval.decide', 'expenses.approve']), decideIncomeController);
  router.patch('/income/:id/cancel', requireAnyPermission(['finance.income.manage', 'expenses.approve']), cancelIncomeController);

  // Approvals Queue
  router.get(
    '/approvals',
    requireAnyPermission(['finance.approval.decide', 'expenses.approve', 'finance.read']),
    listFinanceApprovalsController,
  );

  // Sales Invoices (GST-compatible over commercial_documents)
  router.get('/invoices', requireAnyPermission(['invoices.read', 'finance.read']), listSalesInvoicesController);
  router.get('/invoices/:id', requireAnyPermission(['invoices.read', 'finance.read']), getSalesInvoiceDetailController);
  router.get('/invoices/:id/pdf', requireAnyPermission(['invoices.read', 'finance.read']), downloadSalesInvoicePdfController);
  router.post('/invoices', requireAnyPermission(['finance.invoice.manage', 'invoices.approve']), createSalesInvoiceController);
  router.post('/invoices/:id/revise', requireAnyPermission(['finance.invoice.manage', 'invoices.approve']), reviseSalesInvoiceController);
  router.patch('/invoices/:id/transition', requireAnyPermission(['finance.invoice.manage', 'invoices.approve']), transitionSalesInvoiceController);
  router.patch('/invoices/:id/cancel', requireAnyPermission(['finance.invoice.manage', 'invoices.approve']), cancelSalesInvoiceController);
  router.post('/invoices/:id/email', requireAnyPermission(['finance.invoice.manage', 'invoices.approve']), sendSalesInvoiceEmailController);

  // Customer & Supplier Payments (single + multi-allocation) & AR/AP
  router.get('/customer-payments', requirePermission('payments.read'), listCustomerPaymentsController);
  router.post(
    '/customer-payments',
    requireAnyPermission(['invoices.approve', 'expenses.approve']),
    recordCustomerPaymentController,
  );
  router.post(
    '/customer-payments/multi',
    requireAnyPermission(['finance.payment.manage', 'invoices.approve', 'expenses.approve']),
    recordMultiCustomerPaymentController,
  );
  router.patch(
    '/customer-payments/:id/reverse',
    requireAnyPermission(['finance.payment.manage', 'expenses.approve']),
    reverseCustomerPaymentController,
  );

  router.get('/supplier-payments', requirePermission('payments.read'), listSupplierPaymentsController);
  router.post('/supplier-payments', requirePermission('expenses.approve'), recordSupplierPaymentController);
  router.post(
    '/supplier-payments/multi',
    requireAnyPermission(['finance.payment.manage', 'expenses.approve']),
    recordMultiSupplierPaymentController,
  );

  router.get('/outstanding', requirePermission('payments.read'), listOutstandingController);
  router.get('/receivables', requireAnyPermission(['payments.read', 'finance.read']), listReceivablesAgeingController);
  router.get('/payables', requireAnyPermission(['payments.read', 'finance.read']), listPayablesAgeingController);
  router.get('/follow-ups', requireAnyPermission(['payments.read', 'finance.read']), listFollowUpsController);
  router.post('/follow-ups', requireAnyPermission(['finance.payment.manage', 'expenses.approve', 'payments.read']), createFollowUpController);
  router.get('/party-statement/:partyType/:partyId', requireAnyPermission(['payments.read', 'finance.read']), getPartyStatementController);

  // Cash & Bank + Chart of Accounts + Journals + Reconciliation
  router.get('/account-groups', requireAnyPermission(['finance.account.read', 'finance.ledger.read', 'finance.read']), listAccountGroupsController);
  router.get('/accounts', requireAnyPermission(['finance.account.read', 'finance.ledger.read', 'finance.read']), listAccountsController);
  router.post('/accounts', requireAnyPermission(['finance.account.manage', 'expenses.approve']), createAccountController);
  router.post('/transfers', requireAnyPermission(['finance.account.manage', 'expenses.approve']), createInternalTransferController);

  router.get('/journals', requireAnyPermission(['finance.ledger.read', 'finance.read']), listJournalEntriesController);
  router.post('/journals', requireAnyPermission(['finance.journal.manage', 'expenses.approve']), createJournalEntryController);
  router.patch('/journals/:id/post', requireAnyPermission(['finance.journal.manage', 'expenses.approve']), postJournalEntryController);
  router.patch('/journals/:id/reverse', requireAnyPermission(['finance.journal.manage', 'expenses.approve']), reverseJournalEntryController);
  router.get('/trial-balance', requireAnyPermission(['finance.ledger.read', 'finance.read']), getTrialBalanceController);
  router.get('/accounts/:id/ledger', requireAnyPermission(['finance.ledger.read', 'finance.read']), getAccountLedgerController);

  router.get('/reconciliations', requireAnyPermission(['finance.account.read', 'finance.read']), listReconciliationsController);
  router.post('/reconciliations', requireAnyPermission(['finance.account.manage', 'expenses.approve']), createBankReconciliationController);
  router.get('/reconciliations/:id/lines', requireAnyPermission(['finance.account.read', 'finance.read']), getReconciliationLinesController);
  router.patch('/reconciliations/lines/:lineId/match', requireAnyPermission(['finance.account.manage', 'expenses.approve']), matchReconciliationLineController);

  // GST, Credit/Debit Notes, Budgets, Recurring, Payroll & Reports
  router.get('/gst/rates', requireAnyPermission(['finance.gst.manage', 'finance.read']), listTaxRatesController);
  router.post('/gst/rates', requireAnyPermission(['finance.gst.manage', 'expenses.approve']), createTaxRateController);
  router.get('/gst/summary', requireAnyPermission(['finance.gst.manage', 'finance.read']), getGstSummaryController);

  router.get('/credit-debit-notes', requireAnyPermission(['finance.notes.manage', 'finance.read']), listCreditDebitNotesController);
  router.post('/credit-debit-notes', requireAnyPermission(['finance.notes.manage', 'expenses.approve']), createCreditDebitNoteController);
  router.patch('/credit-debit-notes/:id/decision', requireAnyPermission(['finance.notes.manage', 'expenses.approve']), decideCreditDebitNoteController);

  router.get('/budgets', requireAnyPermission(['finance.budget.manage', 'finance.read']), listBudgetsController);
  router.post('/budgets', requireAnyPermission(['finance.budget.manage', 'expenses.approve']), createBudgetController);
  router.patch('/budgets/:id/action', requireAnyPermission(['finance.budget.manage', 'expenses.approve']), actionBudgetController);

  router.get('/recurring', requireAnyPermission(['finance.recurring.manage', 'finance.read']), listRecurringTemplatesController);
  router.post('/recurring', requireAnyPermission(['finance.recurring.manage', 'expenses.approve']), createRecurringTemplateController);
  router.patch('/recurring/:id/pause', requireAnyPermission(['finance.recurring.manage', 'expenses.approve']), toggleRecurringPauseController);
  router.post('/recurring/run-due', requireAnyPermission(['finance.recurring.manage', 'expenses.approve']), runDueRecurringTemplatesController);

  router.get('/payroll-summary', requireAnyPermission(['finance.read', 'payroll.read']), getPayrollFinanceSummaryController);
  router.post('/payroll-summary/:runId/post-journal', requireAnyPermission(['finance.journal.manage', 'expenses.approve']), postPayrollJournalController);

  router.get('/reports', requireAnyPermission(['finance.export', 'finance.read', 'reports.read']), getFinancialReportController);

  return router;
}
