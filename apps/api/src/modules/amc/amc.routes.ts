import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createAmcContractController,
  listAmcContractsController,
  listAmcVisitsController,
  renewAmcContractController,
  updateAmcVisitController,
} from './amc.controller.js';

export function createAmcRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/contracts', requirePermission('amc.read'), listAmcContractsController);
  router.post('/contracts', requirePermission('amc.create'), createAmcContractController);
  router.post('/contracts/:contractId/renew', requirePermission('amc.update'), renewAmcContractController);
  router.get('/visits', requirePermission('amc.read'), listAmcVisitsController);
  router.patch('/visits/:visitId', requirePermission('amc.update'), updateAmcVisitController);

  return router;
}
