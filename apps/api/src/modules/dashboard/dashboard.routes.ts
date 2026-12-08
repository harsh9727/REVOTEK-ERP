import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import { dashboardMyController, dashboardOverviewController } from './dashboard.controller.js';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/my', dashboardMyController);
  router.get('/overview', requirePermission('dashboard.read'), dashboardOverviewController);

  return router;
}
