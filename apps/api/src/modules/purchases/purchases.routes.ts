import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  acknowledgePurchaseOrderController,
  amendPurchaseOrderController,
  approvePurchaseOrderController,
  approvePurchaseRequestController,
  cancelPurchaseOrderController,
  closeRfqController,
  createBudgetController,
  createComparisonController,
  createGoodsReceiptController,
  createPurchaseOrderController,
  createPurchaseRequestController,
  createPurchaseReturnController,
  createQuotationController,
  createRfqController,
  createSupplierController,
  createSupplierEvaluationController,
  createSupplierInvoiceController,
  decideApprovalController,
  decideBudgetController,
  downloadComparisonPdfController,
  downloadPoPdfController,
  downloadPrPdfController,
  getPurchaseDashboardController,
  getPurchaseOrderDetailController,
  getPurchaseReportsController,
  getPurchaseRequestDetailController,
  getPurchaseSettingsController,
  listApprovalsController,
  listBudgetsController,
  listGoodsReceiptsController,
  listPurchaseOrdersController,
  listPurchaseRequestsController,
  listPurchaseReturnsController,
  listQuotationsController,
  listRfqsController,
  listSupplierInvoicesController,
  listSupplierPerformanceController,
  listSuppliersController,
  listComparisonsController,
  sendPurchaseOrderController,
  sendRfqController,
  submitPurchaseRequestController,
  transitionPurchaseReturnController,
  updatePurchaseSettingsController,
  verifySupplierInvoiceController,
} from './purchases.controller.js';

const READ_ANY = ['purchases.read', 'purchase.view'];

export function createPurchasesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard, Reports & Settings
  router.get('/dashboard', requireAnyPermission([...READ_ANY, 'purchase.dashboard.view']), getPurchaseDashboardController);
  router.get('/reports', requireAnyPermission([...READ_ANY, 'purchase.reports.view']), getPurchaseReportsController);
  router.get('/reports/export', requireAnyPermission([...READ_ANY, 'purchase.reports.export']), getPurchaseReportsController);
  router.get('/settings', requireAnyPermission([...READ_ANY, 'purchase.settings.manage']), getPurchaseSettingsController);
  router.put('/settings', requireAnyPermission(['purchase.settings.manage', 'purchases.approve']), updatePurchaseSettingsController);

  // Suppliers & Performance
  router.get('/suppliers', requireAnyPermission(['suppliers.read', 'purchases.read', 'purchase.view']), listSuppliersController);
  router.post('/suppliers', requirePermission('purchases.approve'), createSupplierController);
  router.get('/supplier-performance', requireAnyPermission(['suppliers.read', ...READ_ANY]), listSupplierPerformanceController);
  router.post('/supplier-performance/evaluations', requireAnyPermission(['purchases.approve', 'purchase.supplier.select']), createSupplierEvaluationController);

  // Purchase Requests & Approvals
  router.get('/requests', requireAnyPermission(READ_ANY), listPurchaseRequestsController);
  router.get('/requests/:id', requireAnyPermission(READ_ANY), getPurchaseRequestDetailController);
  router.get('/requests/:id/pdf', requireAnyPermission(READ_ANY), downloadPrPdfController);
  router.post('/requests', requireAnyPermission(['purchases.approve', 'purchase.request.create']), createPurchaseRequestController);
  router.post('/requests/:id/submit', requireAnyPermission(['purchases.approve', 'purchase.request.submit']), submitPurchaseRequestController);
  router.patch('/requests/:id/decision', requireAnyPermission(['purchases.approve', 'purchase.request.approve', 'purchase.request.reject']), approvePurchaseRequestController);

  router.get('/approvals', requireAnyPermission([...READ_ANY, 'purchase.request.approve', 'purchase.order.approve']), listApprovalsController);
  router.post('/approvals/:id/decision', requireAnyPermission(['purchases.approve', 'purchase.request.approve', 'purchase.order.approve']), decideApprovalController);

  // RFQ, Quotations & Comparisons
  router.get('/rfqs', requireAnyPermission([...READ_ANY, 'purchase.rfq.manage']), listRfqsController);
  router.post('/rfqs', requireAnyPermission(['purchases.approve', 'purchase.rfq.manage']), createRfqController);
  router.post('/rfqs/:id/send', requireAnyPermission(['purchases.approve', 'purchase.rfq.manage']), sendRfqController);
  router.post('/rfqs/:id/close', requireAnyPermission(['purchases.approve', 'purchase.rfq.manage']), closeRfqController);

  router.get('/quotations', requireAnyPermission([...READ_ANY, 'purchase.quotation.manage']), listQuotationsController);
  router.post('/quotations', requireAnyPermission(['purchases.approve', 'purchase.quotation.manage']), createQuotationController);

  router.get('/quotation-comparisons', requireAnyPermission([...READ_ANY, 'purchase.quotation.compare']), listComparisonsController);
  router.get('/quotation-comparisons/:id/pdf', requireAnyPermission([...READ_ANY, 'purchase.quotation.compare']), downloadComparisonPdfController);
  router.post('/quotation-comparisons', requireAnyPermission(['purchases.approve', 'purchase.supplier.select']), createComparisonController);

  // Purchase Orders & Amendments
  router.get('/orders', requireAnyPermission(READ_ANY), listPurchaseOrdersController);
  router.get('/orders/:id', requireAnyPermission(READ_ANY), getPurchaseOrderDetailController);
  router.get('/orders/:id/pdf', requireAnyPermission(READ_ANY), downloadPoPdfController);
  router.post('/orders', requireAnyPermission(['purchases.approve', 'purchase.order.create']), createPurchaseOrderController);
  router.patch('/orders/:id/approve', requireAnyPermission(['purchases.approve', 'purchase.order.approve']), approvePurchaseOrderController);
  router.post('/orders/:id/send', requireAnyPermission(['purchases.approve', 'purchase.order.update']), sendPurchaseOrderController);
  router.post('/orders/:id/acknowledge', requireAnyPermission(['purchases.approve', 'purchase.order.update']), acknowledgePurchaseOrderController);
  router.post('/orders/:id/amend', requireAnyPermission(['purchases.approve', 'purchase.order.update']), amendPurchaseOrderController);
  router.post('/orders/:id/cancel', requireAnyPermission(['purchases.approve', 'purchase.order.cancel']), cancelPurchaseOrderController);

  // Goods Receipts (View / Reference + Legacy Direct POST)
  router.get('/receipts', requireAnyPermission([...READ_ANY, 'purchase.receipt.view']), listGoodsReceiptsController);
  router.post('/receipts', requirePermission('purchases.approve'), createGoodsReceiptController);

  // Supplier Invoices & 3-Way Match
  router.get('/invoices', requireAnyPermission([...READ_ANY, 'payments.read']), listSupplierInvoicesController);
  router.post('/invoices', requireAnyPermission(['purchases.approve', 'expenses.approve']), createSupplierInvoiceController);
  router.post('/invoices/:id/verify', requireAnyPermission(['purchases.approve', 'expenses.approve']), verifySupplierInvoiceController);

  // Purchase Returns
  router.get('/returns', requireAnyPermission([...READ_ANY, 'purchase.return.manage']), listPurchaseReturnsController);
  router.post('/returns', requireAnyPermission(['purchases.approve', 'purchase.return.manage']), createPurchaseReturnController);
  router.post('/returns/:id/transition', requireAnyPermission(['purchases.approve', 'purchase.return.manage']), transitionPurchaseReturnController);

  // Purchase Budgets
  router.get('/budgets', requireAnyPermission([...READ_ANY, 'purchase.budget.view']), listBudgetsController);
  router.post('/budgets', requireAnyPermission(['purchases.approve', 'purchase.budget.manage']), createBudgetController);
  router.post('/budgets/:id/decision', requireAnyPermission(['purchases.approve', 'purchase.budget.manage']), decideBudgetController);

  return router;
}
