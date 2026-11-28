import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  approvePurchaseOrderController,
  approvePurchaseRequestController,
  createGoodsReceiptController,
  createPurchaseOrderController,
  createPurchaseRequestController,
  createPurchaseReturnController,
  createSupplierController,
  createSupplierInvoiceController,
  listGoodsReceiptsController,
  listPurchaseOrdersController,
  listPurchaseRequestsController,
  listPurchaseReturnsController,
  listSupplierInvoicesController,
  listSuppliersController,
} from './purchases.controller.js';

export function createPurchasesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/suppliers', requirePermission('suppliers.read'), listSuppliersController);
  router.post('/suppliers', requirePermission('purchases.approve'), createSupplierController);

  router.get('/requests', requirePermission('purchases.read'), listPurchaseRequestsController);
  router.post('/requests', requirePermission('purchases.approve'), createPurchaseRequestController);
  router.patch(
    '/requests/:id/decision',
    requirePermission('purchases.approve'),
    approvePurchaseRequestController,
  );

  router.get('/orders', requirePermission('purchases.read'), listPurchaseOrdersController);
  router.post('/orders', requirePermission('purchases.approve'), createPurchaseOrderController);
  router.patch(
    '/orders/:id/approve',
    requirePermission('purchases.approve'),
    approvePurchaseOrderController,
  );

  router.get('/receipts', requirePermission('purchases.read'), listGoodsReceiptsController);
  router.post('/receipts', requirePermission('purchases.approve'), createGoodsReceiptController);

  router.get('/invoices', requirePermission('purchases.read'), listSupplierInvoicesController);
  router.post('/invoices', requirePermission('purchases.approve'), createSupplierInvoiceController);

  router.get('/returns', requirePermission('purchases.read'), listPurchaseReturnsController);
  router.post('/returns', requirePermission('purchases.approve'), createPurchaseReturnController);

  return router;
}
