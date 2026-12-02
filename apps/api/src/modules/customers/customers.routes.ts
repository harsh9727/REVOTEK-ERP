import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  convertLeadController,
  createContactController,
  createCustomerController,
  createElevatorController,
  createServiceHistoryController,
  createSiteController,
  getCustomer360Controller,
  listContactsController,
  listCustomersController,
  listElevatorsController,
  listServiceHistoryController,
  listSitesController,
} from './customers.controller.js';

export function createCustomersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('customers.read'), listCustomersController);
  router.post('/', requirePermission('customers.create'), createCustomerController);
  router.post('/convert-lead/:leadId', requirePermission('customers.create'), convertLeadController);

  router.get('/contacts', requirePermission('customers.read'), listContactsController);
  router.post('/contacts', requirePermission('customers.create'), createContactController);

  router.get('/sites', requirePermission('sites.read'), listSitesController);
  router.post('/sites', requirePermission('sites.create'), createSiteController);

  router.get('/elevators', requirePermission('elevators.read'), listElevatorsController);
  router.post('/elevators', requirePermission('elevators.create'), createElevatorController);

  router.get('/service-history', requirePermission('elevators.read'), listServiceHistoryController);
  router.post('/service-history', requirePermission('elevators.create'), createServiceHistoryController);

  router.get('/:customerId/profile', requirePermission('customers.read'), getCustomer360Controller);

  return router;
}
