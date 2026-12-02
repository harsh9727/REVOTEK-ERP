import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  assignLeadController,
  createAmcOpportunityController,
  createCommunicationController,
  createCrmTaskLinkController,
  createEnquiryController,
  createFollowUpController,
  createLeadController,
  createLeadSourceController,
  createOpportunityController,
  createServiceCatalogueController,
  createSiteVisitController,
  getCrmDashboardController,
  getCrmReportsController,
  getCrmSettingsController,
  getLeadDetailController,
  listAmcOpportunitiesController,
  listCommunicationsController,
  listEnquiriesController,
  listFollowUpsController,
  listLeadSourcesController,
  listLeadsController,
  listOpportunitiesController,
  listServiceCatalogueController,
  listSiteVisitsController,
  syncAmcRenewalsController,
  updateAmcOpportunityController,
  updateCrmSettingsController,
  updateEnquiryController,
  updateFollowUpController,
  updateLeadStageController,
  updateOpportunityController,
  updateOpportunityStageController,
  updateSiteVisitController,
} from './crm.controller.js';

export function createCrmRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard & Reports & Settings
  router.get('/dashboard', requirePermission('leads.read'), getCrmDashboardController);
  router.get('/reports', requirePermission('leads.read'), getCrmReportsController);
  router.get('/settings', requirePermission('leads.read'), getCrmSettingsController);
  router.put('/settings', requirePermission('crm.settings.manage'), updateCrmSettingsController);

  // Sources & Service Catalogue
  router.get('/sources', requirePermission('leads.read'), listLeadSourcesController);
  router.post('/sources', requirePermission('leads.create'), createLeadSourceController);
  router.get('/services', requirePermission('leads.read'), listServiceCatalogueController);
  router.post('/services', requirePermission('crm.settings.manage'), createServiceCatalogueController);

  // Leads
  router.get('/leads', requirePermission('leads.read'), listLeadsController);
  router.post('/leads', requirePermission('leads.create'), createLeadController);
  router.get('/leads/:leadId/detail', requirePermission('leads.read'), getLeadDetailController);
  router.post('/leads/:leadId/assign', requirePermission('leads.assign'), assignLeadController);
  router.post('/leads/:leadId/stage', requirePermission('leads.update'), updateLeadStageController);

  // Enquiries
  router.get('/enquiries', requirePermission('leads.read'), listEnquiriesController);
  router.post('/enquiries', requirePermission('leads.create'), createEnquiryController);
  router.patch('/enquiries/:enquiryId', requirePermission('leads.update'), updateEnquiryController);

  // Opportunities & Sales Pipeline
  router.get('/opportunities', requirePermission('leads.read'), listOpportunitiesController);
  router.post('/opportunities', requirePermission('leads.create'), createOpportunityController);
  router.patch('/opportunities/:opportunityId', requirePermission('leads.update'), updateOpportunityController);
  router.post('/opportunities/:opportunityId/stage', requirePermission('leads.update'), updateOpportunityStageController);

  // Follow-ups
  router.get('/follow-ups', requirePermission('leads.read'), listFollowUpsController);
  router.post('/follow-ups', requirePermission('leads.update'), createFollowUpController);
  router.patch('/follow-ups/:followUpId/complete', requirePermission('leads.update'), updateFollowUpController);

  // Site Visits & Sales Inspections
  router.get('/site-visits', requirePermission('leads.read'), listSiteVisitsController);
  router.post('/site-visits', requirePermission('leads.update'), createSiteVisitController);
  router.patch('/site-visits/:visitId', requirePermission('leads.update'), updateSiteVisitController);

  // Communication Timeline & Task Integration
  router.get('/communications', requirePermission('leads.read'), listCommunicationsController);
  router.post('/communications', requirePermission('leads.update'), createCommunicationController);
  router.post('/tasks', requirePermission('tasks.create'), createCrmTaskLinkController);

  // AMC Renewal Sales Pipeline
  router.get('/amc-opportunities', requirePermission('amc.read'), listAmcOpportunitiesController);
  router.post('/amc-opportunities', requirePermission('leads.create'), createAmcOpportunityController);
  router.patch('/amc-opportunities/:amcOppId', requirePermission('leads.update'), updateAmcOpportunityController);
  router.post('/amc-opportunities/sync', requirePermission('leads.update'), syncAmcRenewalsController);

  return router;
}
