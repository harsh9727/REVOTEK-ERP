import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createCategoryController,
  createItemController,
  createUnitController,
  createWarehouseController,
  listCategoriesController,
  listItemsController,
  listLedgerController,
  listUnitsController,
  listWarehousesController,
  recordMovementController,
} from './inventory.controller.js';

export function createInventoryRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/categories', requirePermission('inventory.read'), listCategoriesController);
  router.post('/categories', requirePermission('inventory.write'), createCategoryController);

  router.get('/units', requirePermission('inventory.read'), listUnitsController);
  router.post('/units', requirePermission('inventory.write'), createUnitController);

  router.get('/warehouses', requirePermission('inventory.read'), listWarehousesController);
  router.post('/warehouses', requirePermission('inventory.write'), createWarehouseController);

  router.get('/items', requirePermission('inventory.read'), listItemsController);
  router.post('/items', requirePermission('inventory.write'), createItemController);

  router.get('/ledger', requirePermission('inventory.read'), listLedgerController);
  router.post('/movements', requirePermission('inventory.write'), recordMovementController);

  return router;
}
