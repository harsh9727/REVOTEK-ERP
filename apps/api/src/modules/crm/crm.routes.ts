import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createFollowUpController,
  createLeadController,
  createLeadSourceController,
  listFollowUpsController,
  listLeadSourcesController,
  listLeadsController,
  updateLeadStageController,
} from './crm.controller.js';

export function createCrmRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/sources', requirePermission('leads.read'), listLeadSourcesController);
  router.post('/sources', requirePermission('leads.create'), createLeadSourceController);
  router.get('/leads', requirePermission('leads.read'), listLeadsController);
  router.post('/leads', requirePermission('leads.create'), createLeadController);
  router.post('/leads/:leadId/stage', requirePermission('leads.update'), updateLeadStageController);
  router.get('/follow-ups', requirePermission('leads.read'), listFollowUpsController);
  router.post('/follow-ups', requirePermission('leads.update'), createFollowUpController);

  return router;
}
