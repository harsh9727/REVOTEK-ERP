import { Router } from 'express';
import { requireAnyPermission, requireAuth } from '../../middleware/auth.js';
import {
  acknowledgeMaterialIssueController,
  assignToolController,
  convertReservationController,
  createAdjustmentController,
  createCategoryController,
  createGrnController,
  createItemController,
  createMaterialIssueController,
  createMaterialReturnController,
  createReservationController,
  createSerialBatchController,
  createToolController,
  createTransferController,
  createUnitController,
  createWarehouseController,
  decideAdjustmentController,
  decideMaterialIssueController,
  deleteCategoryController,
  deleteItemController,
  deleteUnitController,
  deleteWarehouseController,
  dispatchTransferController,
  downloadMaterialIssueSlipController,
  getInventoryDashboardController,
  getInventoryReportController,
  getInventorySettingsController,
  getItemDetailController,
  listAdjustmentsController,
  listCategoriesController,
  listGrnsController,
  listItemsController,
  listLedgerController,
  listMaterialIssuesController,
  listMaterialReturnsController,
  listReservationsController,
  listSerialBatchesController,
  listStockBalancesController,
  listToolsController,
  listTransfersController,
  listUnitsController,
  listWarehousesController,
  receiveTransferController,
  reconcileStockController,
  recordMovementController,
  releaseReservationController,
  returnToolController,
  updateCategoryController,
  updateInventorySettingsController,
  updateItemController,
  updateSerialBatchStatusController,
  updateUnitController,
  updateWarehouseController,
  verifyGrnController,
  verifyMaterialReturnController,
} from './inventory.controller.js';

const READ_ANY = ['inventory.read', 'inventory.view', 'inventory.stock.view'];
const ITEMS_WRITE = ['inventory.write', 'inventory.items.manage', 'inventory.create', 'inventory.update'];
const CAT_WRITE = ['inventory.write', 'inventory.categories.manage'];
const WH_WRITE = ['inventory.write', 'inventory.warehouses.manage'];

export function createInventoryRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard, Settings, Balances, Reconciliation & Reports
  router.get('/dashboard', requireAnyPermission(READ_ANY), getInventoryDashboardController);
  router.get('/stock', requireAnyPermission(READ_ANY), listStockBalancesController);
  router.get('/reconcile', requireAnyPermission(['inventory.approve', 'inventory.write']), reconcileStockController);
  router.get('/reports', requireAnyPermission([...READ_ANY, 'inventory.reports.view']), getInventoryReportController);
  router.get('/reports/export', requireAnyPermission(['inventory.reports.export', 'inventory.read']), getInventoryReportController);
  router.get('/settings', requireAnyPermission([...READ_ANY, 'inventory.settings.manage']), getInventorySettingsController);
  router.put('/settings', requireAnyPermission(['inventory.settings.manage', 'inventory.write']), updateInventorySettingsController);

  // Categories & Units
  router.get('/categories', requireAnyPermission(READ_ANY), listCategoriesController);
  router.post('/categories', requireAnyPermission(CAT_WRITE), createCategoryController);
  router.patch('/categories/:id', requireAnyPermission(CAT_WRITE), updateCategoryController);
  router.delete('/categories/:id', requireAnyPermission(CAT_WRITE), deleteCategoryController);

  router.get('/units', requireAnyPermission(READ_ANY), listUnitsController);
  router.post('/units', requireAnyPermission(CAT_WRITE), createUnitController);
  router.patch('/units/:id', requireAnyPermission(CAT_WRITE), updateUnitController);
  router.delete('/units/:id', requireAnyPermission(CAT_WRITE), deleteUnitController);

  // Warehouses
  router.get('/warehouses', requireAnyPermission(READ_ANY), listWarehousesController);
  router.post('/warehouses', requireAnyPermission(WH_WRITE), createWarehouseController);
  router.patch('/warehouses/:id', requireAnyPermission(WH_WRITE), updateWarehouseController);
  router.delete('/warehouses/:id', requireAnyPermission(WH_WRITE), deleteWarehouseController);

  // Items
  router.get('/items', requireAnyPermission(READ_ANY), listItemsController);
  router.get('/items/:id', requireAnyPermission(READ_ANY), getItemDetailController);
  router.post('/items', requireAnyPermission(ITEMS_WRITE), createItemController);
  router.patch('/items/:id', requireAnyPermission(ITEMS_WRITE), updateItemController);
  router.delete('/items/:id', requireAnyPermission(['inventory.archive', 'inventory.write']), deleteItemController);

  // Ledger & Direct Stock Movements
  router.get('/ledger', requireAnyPermission(READ_ANY), listLedgerController);
  router.get('/stock-transactions', requireAnyPermission(READ_ANY), listLedgerController);
  router.post(
    '/movements',
    // The service narrows this by movement type.
    requireAnyPermission(['inventory.write', 'inventory.stock.inward', 'inventory.transfer.manage']),
    recordMovementController,
  );

  // GRN Verification & Store Receipt
  router.get('/grn', requireAnyPermission([...READ_ANY, 'inventory.grn.manage', 'purchases.read']), listGrnsController);
  router.post('/grn', requireAnyPermission(['inventory.grn.manage', 'inventory.write', 'purchases.approve']), createGrnController);
  router.post('/grn/:grnId/verify', requireAnyPermission(['inventory.grn.manage', 'inventory.approve', 'inventory.write']), verifyGrnController);

  // Material Issues & Returns
  router.get('/material-issues', requireAnyPermission([...READ_ANY, 'inventory.material.issue']), listMaterialIssuesController);
  router.post('/material-issues', requireAnyPermission(['inventory.material.issue', 'inventory.write', 'tasks.materials.request']), createMaterialIssueController);
  router.post('/material-issues/:issueId/decision', requireAnyPermission(['inventory.approve', 'inventory.material.issue', 'inventory.write']), decideMaterialIssueController);
  router.post('/material-issues/:issueId/acknowledge', requireAnyPermission([...READ_ANY, 'inventory.material.issue']), acknowledgeMaterialIssueController);
  router.get('/material-issues/:issueId/slip', requireAnyPermission([...READ_ANY, 'inventory.material.issue']), downloadMaterialIssueSlipController);

  router.get('/material-returns', requireAnyPermission([...READ_ANY, 'inventory.material.return']), listMaterialReturnsController);
  router.post('/material-returns', requireAnyPermission(['inventory.material.return', 'inventory.write', 'tasks.materials.request']), createMaterialReturnController);
  router.post('/material-returns/:returnId/verify', requireAnyPermission(['inventory.approve', 'inventory.material.return', 'inventory.write']), verifyMaterialReturnController);

  // Warehouse Transfers & Stock Adjustments
  router.get('/transfers', requireAnyPermission([...READ_ANY, 'inventory.transfer.manage']), listTransfersController);
  router.post('/transfers', requireAnyPermission(['inventory.transfer.manage', 'inventory.write']), createTransferController);
  router.post('/transfers/:transferId/dispatch', requireAnyPermission(['inventory.transfer.manage', 'inventory.approve', 'inventory.write']), dispatchTransferController);
  router.post('/transfers/:transferId/receive', requireAnyPermission(['inventory.transfer.manage', 'inventory.write']), receiveTransferController);

  router.get('/adjustments', requireAnyPermission([...READ_ANY, 'inventory.adjustment.manage']), listAdjustmentsController);
  router.post('/adjustments', requireAnyPermission(['inventory.adjustment.manage', 'inventory.write']), createAdjustmentController);
  router.post('/adjustments/:adjustmentId/decision', requireAnyPermission(['inventory.approve', 'inventory.write']), decideAdjustmentController);

  // Reservations, Serial/Batch & Tools
  router.get('/reservations', requireAnyPermission([...READ_ANY, 'inventory.reservation.manage']), listReservationsController);
  router.post('/reservations', requireAnyPermission(['inventory.reservation.manage', 'inventory.write']), createReservationController);
  router.post('/reservations/:reservationId/release', requireAnyPermission(['inventory.reservation.manage', 'inventory.write']), releaseReservationController);
  router.post('/reservations/:reservationId/convert-to-issue', requireAnyPermission(['inventory.reservation.manage', 'inventory.material.issue', 'inventory.write']), convertReservationController);

  router.get('/serial-numbers', requireAnyPermission(READ_ANY), listSerialBatchesController);
  router.post('/serial-numbers', requireAnyPermission(['inventory.items.manage', 'inventory.stock.inward', 'inventory.write']), createSerialBatchController);
  router.patch('/serial-numbers/:id/status', requireAnyPermission(['inventory.items.manage', 'inventory.material.issue', 'inventory.write']), updateSerialBatchStatusController);

  router.get('/tools', requireAnyPermission([...READ_ANY, 'inventory.tools.manage']), listToolsController);
  router.post('/tools', requireAnyPermission(['inventory.tools.manage', 'inventory.write']), createToolController);
  router.post('/tools/:toolId/assign', requireAnyPermission(['inventory.tools.manage', 'inventory.write']), assignToolController);
  router.post('/tools/:toolId/return', requireAnyPermission(['inventory.tools.manage', 'inventory.write']), returnToolController);

  return router;
}
