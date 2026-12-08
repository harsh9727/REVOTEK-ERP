import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  amendAmcContractController,
  assignAmcVisitController,
  checkAmcCoverageController,
  createAmcBillingMilestoneController,
  createAmcContractController,
  createAmcPackageController,
  deleteAmcContractController,
  downloadAmcVisitReportPdfController,
  generateAmcMilestoneInvoiceController,
  generateAmcVisitsController,
  getAmcCalendarController,
  getAmcContractDetailController,
  getAmcDashboardController,
  getAmcReportController,
  getAmcSettingsController,
  getAmcVisitDetailController,
  listAmcBillingMilestonesController,
  listAmcContractsController,
  listAmcPackagesController,
  listAmcRenewalsQueueController,
  listAmcVisitsController,
  renewAmcContractController,
  transitionAmcContractStatusController,
  updateAmcContractController,
  updateAmcPackageController,
  updateAmcSettingsController,
  updateAmcVisitController,
  upsertAmcRenewalFollowupController,
} from './amc.controller.js';

export function createAmcRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard, Calendar, Coverage, Reports & Settings
  router.get('/dashboard', requirePermission('amc.read'), getAmcDashboardController);
  router.get('/calendar', requirePermission('amc.read'), getAmcCalendarController);
  router.get('/coverage-check', requirePermission('amc.read'), checkAmcCoverageController);
  router.get('/reports', requirePermission('amc.read'), getAmcReportController);
  router.get('/reports/export', requirePermission('amc.export'), getAmcReportController);
  router.get('/settings', requirePermission('amc.read'), getAmcSettingsController);
  router.put('/settings', requirePermission('amc.settings.manage'), updateAmcSettingsController);

  // Packages / Templates
  router.get('/packages', requirePermission('amc.read'), listAmcPackagesController);
  router.post('/packages', requirePermission('amc.settings.manage'), createAmcPackageController);
  router.patch('/packages/:packageId', requirePermission('amc.settings.manage'), updateAmcPackageController);

  // Renewals Pipeline
  router.get('/renewals/queue', requirePermission('amc.read'), listAmcRenewalsQueueController);
  router.put(
    '/contracts/:contractId/renewal-followup',
    requirePermission('amc.update'),
    upsertAmcRenewalFollowupController,
  );

  // Contracts Lifecycle & Detail
  router.get('/contracts', requirePermission('amc.read'), listAmcContractsController);
  router.get('/contracts/:contractId', requirePermission('amc.read'), getAmcContractDetailController);
  router.post('/contracts', requirePermission('amc.create'), createAmcContractController);
  router.patch('/contracts/:contractId', requirePermission('amc.update'), updateAmcContractController);
  router.delete('/contracts/:contractId', requirePermission('amc.delete'), deleteAmcContractController);
  router.post(
    '/contracts/:contractId/status',
    requirePermission('amc.approve'),
    transitionAmcContractStatusController,
  );
  router.post(
    '/contracts/:contractId/amend',
    requirePermission('amc.update'),
    amendAmcContractController,
  );
  router.post('/contracts/:contractId/renew', requirePermission('amc.update'), renewAmcContractController);
  router.post(
    '/contracts/:contractId/visits/generate',
    requirePermission('amc.visits.assign'),
    generateAmcVisitsController,
  );

  // Service Visits & Dispatch
  router.get('/visits', requirePermission('amc.read'), listAmcVisitsController);
  router.get(
    '/visits/:visitId',
    requireAnyPermission(['amc.read', 'tasks.read']),
    getAmcVisitDetailController,
  );
  router.get(
    '/visits/:visitId/service-report/pdf',
    requireAnyPermission(['amc.read', 'tasks.read']),
    downloadAmcVisitReportPdfController,
  );
  router.post(
    '/visits/:visitId/assign',
    requirePermission('amc.visits.assign'),
    assignAmcVisitController,
  );
  router.patch('/visits/:visitId', requirePermission('amc.update'), updateAmcVisitController);

  // Billing Milestones & Commercial Invoice Generation
  router.get('/billing/milestones', requirePermission('amc.read'), listAmcBillingMilestonesController);
  router.post(
    '/contracts/:contractId/billing/milestones',
    requirePermission('amc.billing.manage'),
    createAmcBillingMilestoneController,
  );
  router.post(
    '/billing/milestones/:milestoneId/generate-invoice',
    requirePermission('amc.billing.manage'),
    generateAmcMilestoneInvoiceController,
  );

  return router;
}
