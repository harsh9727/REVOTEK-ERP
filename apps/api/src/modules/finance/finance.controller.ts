import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createAccountTransferSchema,
  createCreditDebitNoteSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  createFinanceAccountSchema,
  createFinanceBudgetSchema,
  createIncomeSchema,
  createJournalEntrySchema,
  createRecurringTemplateSchema,
  createSalesInvoiceSchema,
  financeDashboardQuerySchema,
  financeListQuerySchema,
  financeReportQuerySchema,
  PAYMENT_MODES,
  recordCustomerPaymentSchema,
  recordSupplierPaymentSchema,
  updateFinanceSettingsSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { resolveFinanceScope } from './finance.scope.js';
import { financeService } from './finance.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function getFinanceDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = financeDashboardQuerySchema.parse(req.query);
    sendSuccess(req, res, await financeService.getDashboard(query));
  } catch (err) {
    next(err);
  }
}

export async function getFinanceSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateFinanceSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = updateFinanceSettingsSchema.parse(req.body);
    sendSuccess(req, res, await financeService.updateSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listExpenseCategoriesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listExpenseCategories());
  } catch (err) {
    next(err);
  }
}

export async function createExpenseCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createExpenseCategorySchema.parse(req.body);
    sendSuccess(req, res, await financeService.createExpenseCategory(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listExpensesController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    sendSuccess(req, res, await financeService.listExpenses(auth));
  } catch (err) {
    next(err);
  }
}

export async function listExpensesPaginatedController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = financeListQuerySchema.parse(req.query);
    const { items, totalItems } = await financeService.listExpensesPaginated(query, auth);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    sendSuccess(req, res, items, 200, {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
    });
  } catch (err) {
    next(err);
  }
}

export async function listMyExpensesController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = financeListQuerySchema.parse(req.query);
    const { items, totalItems } = await financeService.listMyExpenses(query, auth);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    sendSuccess(req, res, items, 200, {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
    });
  } catch (err) {
    next(err);
  }
}

export async function createExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createExpenseSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createExpense(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function submitExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await financeService.submitExpense(id, getActorMeta(req), auth));
  } catch (err) {
    next(err);
  }
}

export async function cancelExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);
    sendSuccess(req, res, await financeService.cancelExpense(id, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function decideExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status, comments } = z
      .object({
        status: z.enum(['approved', 'rejected']),
        comments: z.string().trim().max(400).optional(),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.decideExpense(id, status, getActorMeta(req), comments));
  } catch (err) {
    next(err);
  }
}

export async function listIncomesController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = financeListQuerySchema.parse(req.query);
    const { items, totalItems } = await financeService.listIncomes(query);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    sendSuccess(req, res, items, 200, {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
    });
  } catch (err) {
    next(err);
  }
}

export async function createIncomeController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createIncomeSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createIncome(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDraftIncomeController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const input = createIncomeSchema.partial().parse(req.body);
    sendSuccess(req, res, await financeService.updateDraftIncome(id, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function submitIncomeController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await financeService.submitIncome(id, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function decideIncomeController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { decision, comments } = z
      .object({
        decision: z.enum(['approved', 'rejected', 'fully_received']),
        comments: z.string().trim().max(400).optional(),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.decideIncome(id, decision, comments, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cancelIncomeController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);
    sendSuccess(req, res, await financeService.cancelIncome(id, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listFinanceApprovalsController(req: Request, res: Response, next: NextFunction) {
  try {
    const decision = typeof req.query.decision === 'string' ? req.query.decision : 'pending';
    sendSuccess(req, res, await financeService.listApprovals(decision));
  } catch (err) {
    next(err);
  }
}

// Sales Invoices
export async function listSalesInvoicesController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = financeListQuerySchema.parse(req.query);
    const { items, totalItems } = await financeService.listSalesInvoices(query);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    sendSuccess(req, res, items, 200, {
      page,
      pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
    });
  } catch (err) {
    next(err);
  }
}

export async function getSalesInvoiceDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await financeService.getSalesInvoiceDetail(id));
  } catch (err) {
    next(err);
  }
}

export async function createSalesInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createSalesInvoiceSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createSalesInvoice(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function reviseSalesInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const input = createSalesInvoiceSchema.parse(req.body);
    sendSuccess(req, res, await financeService.reviseSalesInvoice(id, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function transitionSalesInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = z.object({ status: z.enum(['approved', 'issued', 'sent']) }).parse(req.body);
    sendSuccess(req, res, await financeService.transitionSalesInvoice(id, status, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cancelSalesInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);
    sendSuccess(req, res, await financeService.cancelSalesInvoice(id, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function sendSalesInvoiceEmailController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { toEmail } = z.object({ toEmail: z.string().email().optional() }).parse(req.body ?? {});
    sendSuccess(req, res, await financeService.sendSalesInvoiceEmail(id, toEmail));
  } catch (err) {
    next(err);
  }
}

export async function downloadSalesInvoicePdfController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { buffer, filename } = await financeService.renderSalesInvoicePdf(id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

// Payments & AR / AP
export async function listCustomerPaymentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listCustomerPayments());
  } catch (err) {
    next(err);
  }
}

export async function recordCustomerPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = recordCustomerPaymentSchema.parse(req.body);
    sendSuccess(req, res, await financeService.recordCustomerPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function recordMultiCustomerPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const schema = z.object({
      customerId: z.string().uuid(),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amount: z.number().positive(),
      paymentMode: z.enum(PAYMENT_MODES),
      accountId: z.string().uuid().nullable().optional(),
      bankCharges: z.number().min(0).optional(),
      referenceNo: z.string().max(80).optional(),
      notes: z.string().max(400).optional(),
      allocations: z.array(z.object({ invoiceDocumentId: z.string().uuid(), amount: z.number().positive() })),
    });
    const input = schema.parse(req.body);
    sendSuccess(req, res, await financeService.recordMultiCustomerPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function reverseCustomerPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);
    sendSuccess(req, res, await financeService.reverseCustomerPayment(id, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listSupplierPaymentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listSupplierPayments());
  } catch (err) {
    next(err);
  }
}

export async function recordSupplierPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = recordSupplierPaymentSchema.parse(req.body);
    sendSuccess(req, res, await financeService.recordSupplierPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function recordMultiSupplierPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const schema = z.object({
      supplierId: z.string().uuid(),
      paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amount: z.number().positive(),
      paymentMode: z.enum(PAYMENT_MODES),
      accountId: z.string().uuid().nullable().optional(),
      referenceNo: z.string().max(80).optional(),
      notes: z.string().max(400).optional(),
      allocations: z.array(z.object({ supplierInvoiceId: z.string().uuid(), amount: z.number().positive() })),
    });
    const input = schema.parse(req.body);
    sendSuccess(req, res, await financeService.recordMultiSupplierPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listOutstandingController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listOutstanding());
  } catch (err) {
    next(err);
  }
}

export async function listReceivablesAgeingController(req: Request, res: Response, next: NextFunction) {
  try {
    const asOfDate = typeof req.query.asOfDate === 'string' ? req.query.asOfDate : undefined;
    sendSuccess(req, res, await financeService.listReceivablesAgeing(asOfDate));
  } catch (err) {
    next(err);
  }
}

export async function listPayablesAgeingController(req: Request, res: Response, next: NextFunction) {
  try {
    const asOfDate = typeof req.query.asOfDate === 'string' ? req.query.asOfDate : undefined;
    sendSuccess(req, res, await financeService.listPayablesAgeing(asOfDate));
  } catch (err) {
    next(err);
  }
}

export async function listFollowUpsController(req: Request, res: Response, next: NextFunction) {
  try {
    const partyType = z.enum(['customer', 'supplier']).parse(req.query.partyType ?? 'customer');
    sendSuccess(req, res, await financeService.listFollowUps(partyType));
  } catch (err) {
    next(err);
  }
}

export async function createFollowUpController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = z
      .object({
        partyType: z.enum(['customer', 'supplier']),
        customerId: z.string().uuid().nullable().optional(),
        supplierId: z.string().uuid().nullable().optional(),
        invoiceDocumentId: z.string().uuid().nullable().optional(),
        supplierInvoiceId: z.string().uuid().nullable().optional(),
        followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        nextFollowUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
        remarks: z.string().trim().min(2).max(500),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.createFollowUp(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getPartyStatementController(req: Request, res: Response, next: NextFunction) {
  try {
    const partyType = z.enum(['customer', 'supplier']).parse(req.params.partyType);
    const partyId = z.string().uuid().parse(req.params.partyId);
    sendSuccess(req, res, await financeService.getPartyStatement(partyType, partyId));
  } catch (err) {
    next(err);
  }
}

// Cash, Bank, Reconciliation & Double-Entry GL
export async function listAccountGroupsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listAccountGroups());
  } catch (err) {
    next(err);
  }
}

export async function listAccountsController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const scope = resolveFinanceScope(auth);
    sendSuccess(req, res, await financeService.listAccounts(scope.canViewBankDetails));
  } catch (err) {
    next(err);
  }
}

export async function createAccountController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createFinanceAccountSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createAccount(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function createInternalTransferController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createAccountTransferSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createInternalTransfer(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listJournalEntriesController(req: Request, res: Response, next: NextFunction) {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    sendSuccess(req, res, await financeService.listJournalEntries(status));
  } catch (err) {
    next(err);
  }
}

export async function createJournalEntryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createJournalEntrySchema.parse(req.body);
    const idem = req.header('Idempotency-Key') || undefined;
    sendSuccess(req, res, await financeService.createJournalEntry(input, getActorMeta(req), idem), 201);
  } catch (err) {
    next(err);
  }
}

export async function postJournalEntryController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await financeService.postJournalEntry(id, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function reverseJournalEntryController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(400) }).parse(req.body);
    sendSuccess(req, res, await financeService.reverseJournalEntry(id, reason, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getTrialBalanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
    sendSuccess(req, res, await financeService.getTrialBalance(fromDate, toDate));
  } catch (err) {
    next(err);
  }
}

export async function getAccountLedgerController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
    sendSuccess(req, res, await financeService.getAccountLedger(id, fromDate, toDate));
  } catch (err) {
    next(err);
  }
}

export async function listReconciliationsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listReconciliations());
  } catch (err) {
    next(err);
  }
}

export async function createBankReconciliationController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = z
      .object({
        accountId: z.string().uuid(),
        statementFromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        statementToDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        statementClosingBalance: z.number(),
        notes: z.string().max(400).optional(),
        lines: z.array(
          z.object({
            txnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            referenceNo: z.string().max(100).optional(),
            description: z.string().min(1).max(300),
            debitAmount: z.number().min(0),
            creditAmount: z.number().min(0),
          }),
        ),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.createBankReconciliation(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getReconciliationLinesController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await financeService.getReconciliationLines(id));
  } catch (err) {
    next(err);
  }
}

export async function matchReconciliationLineController(req: Request, res: Response, next: NextFunction) {
  try {
    const lineId = z.string().uuid().parse(req.params.lineId);
    const { matchedJournalEntryId } = z
      .object({ matchedJournalEntryId: z.string().uuid().nullable() })
      .parse(req.body);
    sendSuccess(
      req,
      res,
      await financeService.matchReconciliationLine(lineId, matchedJournalEntryId, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

// GST, Credit/Debit Notes, Budgets, Recurring, Payroll & Reports
export async function listTaxRatesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listTaxRates());
  } catch (err) {
    next(err);
  }
}

export async function createTaxRateController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = z
      .object({
        hsnSacCode: z.string().trim().min(2).max(20),
        description: z.string().trim().min(2).max(200),
        gstRatePercent: z.number().min(0).max(28),
        effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.createTaxRate(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getGstSummaryController(req: Request, res: Response, next: NextFunction) {
  try {
    const fromDate = typeof req.query.fromDate === 'string' ? req.query.fromDate : undefined;
    const toDate = typeof req.query.toDate === 'string' ? req.query.toDate : undefined;
    sendSuccess(req, res, await financeService.getGstSummary(fromDate, toDate));
  } catch (err) {
    next(err);
  }
}

export async function listCreditDebitNotesController(req: Request, res: Response, next: NextFunction) {
  try {
    const noteType = typeof req.query.noteType === 'string' ? req.query.noteType : undefined;
    sendSuccess(req, res, await financeService.listCreditDebitNotes(noteType));
  } catch (err) {
    next(err);
  }
}

export async function createCreditDebitNoteController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCreditDebitNoteSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createCreditDebitNote(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function decideCreditDebitNoteController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { action } = z.object({ action: z.enum(['approved', 'applied', 'cancelled']) }).parse(req.body);
    sendSuccess(req, res, await financeService.decideOrApplyCreditDebitNote(id, action, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listBudgetsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listBudgets());
  } catch (err) {
    next(err);
  }
}

export async function createBudgetController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createFinanceBudgetSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createBudget(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function actionBudgetController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const payload = z
      .object({
        action: z.enum(['approve', 'reject', 'revise']),
        newAmount: z.number().positive().optional(),
        reason: z.string().trim().min(3).max(400).optional(),
        isOverride: z.boolean().optional(),
      })
      .parse(req.body);
    sendSuccess(req, res, await financeService.reviseOrApproveBudget(id, payload, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listRecurringTemplatesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listRecurringTemplates());
  } catch (err) {
    next(err);
  }
}

export async function createRecurringTemplateController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createRecurringTemplateSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createRecurringTemplate(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function toggleRecurringPauseController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { isPaused } = z.object({ isPaused: z.boolean() }).parse(req.body);
    sendSuccess(req, res, await financeService.toggleRecurringPause(id, isPaused, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function runDueRecurringTemplatesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.runDueRecurringTemplates(getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getPayrollFinanceSummaryController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.getPayrollFinanceSummary());
  } catch (err) {
    next(err);
  }
}

export async function postPayrollJournalController(req: Request, res: Response, next: NextFunction) {
  try {
    const runId = z.string().uuid().parse(req.params.runId);
    sendSuccess(req, res, await financeService.postPayrollJournal(runId, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getFinancialReportController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = financeReportQuerySchema.parse(req.query);
    sendSuccess(req, res, await financeService.getFinancialReport(query));
  } catch (err) {
    next(err);
  }
}
