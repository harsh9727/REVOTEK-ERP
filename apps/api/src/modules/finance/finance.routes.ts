import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createExpenseCategoryController,
  createExpenseController,
  decideExpenseController,
  listCustomerPaymentsController,
  listExpenseCategoriesController,
  listExpensesController,
  listOutstandingController,
  listSupplierPaymentsController,
  recordCustomerPaymentController,
  recordSupplierPaymentController,
} from './finance.controller.js';

export function createFinanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/expense-categories', requirePermission('expenses.read'), listExpenseCategoriesController);
  router.post('/expense-categories', requirePermission('expenses.approve'), createExpenseCategoryController);

  router.get('/expenses', requirePermission('expenses.read'), listExpensesController);
  router.post('/expenses', requirePermission('expenses.approve'), createExpenseController);
  router.patch('/expenses/:id/decision', requirePermission('expenses.approve'), decideExpenseController);

  router.get('/customer-payments', requirePermission('payments.read'), listCustomerPaymentsController);
  router.post(
    '/customer-payments',
    requireAnyPermission(['invoices.approve', 'expenses.approve']),
    recordCustomerPaymentController,
  );

  router.get('/supplier-payments', requirePermission('payments.read'), listSupplierPaymentsController);
  router.post('/supplier-payments', requirePermission('expenses.approve'), recordSupplierPaymentController);

  router.get('/outstanding', requirePermission('payments.read'), listOutstandingController);

  return router;
}
