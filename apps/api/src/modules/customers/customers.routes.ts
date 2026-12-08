import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  archiveContactController,
  archiveCustomerController,
  archiveCustomerDocumentController,
  getCustomerDocumentDownloadUrlController,
  archiveSiteController,
  bulkCustomersController,
  changeCustomerStatusController,
  convertLeadController,
  createAddressController,
  createContactController,
  createCustomerController,
  createCustomerDocumentController,
  createElevatorController,
  createServiceHistoryController,
  createSiteController,
  getCustomer360Controller,
  getCustomerDashboardController,
  getCustomerReportsController,
  getCustomerSettingsController,
  getElevatorDetailController,
  getSiteDetailController,
  listAddressesController,
  listContactsController,
  listCustomerActivityController,
  listCustomerDocumentsController,
  listCustomersController,
  listElevatorsController,
  listServiceHistoryController,
  listSitesController,
  restoreCustomerController,
  restoreSiteController,
  setPrimaryContactController,
  updateCustomerSettingsController,
} from './customers.controller.js';

export function createCustomersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard, Reports, Settings, Bulk, Activity & Documents (must stay before /:customerId)
  router.get('/dashboard', requirePermission('customers.read'), getCustomerDashboardController);
  router.get('/reports', requirePermission('customers.read'), getCustomerReportsController);
  router.get('/settings', requirePermission('customers.read'), getCustomerSettingsController);
  router.put('/settings', requirePermission('customers.settings.manage'), updateCustomerSettingsController);
  router.post(
    '/bulk',
    requireAnyPermission(['customers.bulk', 'customers.update', 'customers.delete']),
    bulkCustomersController,
  );
  router.get('/activity', requirePermission('customers.read'), listCustomerActivityController);
  router.get(
    '/documents',
    requireAnyPermission(['customer_documents.read', 'customer_documents.manage', 'customers.read']),
    listCustomerDocumentsController,
  );
  router.post(
    '/documents',
    requireAnyPermission(['customer_documents.manage', 'customers.update', 'media.upload']),
    createCustomerDocumentController,
  );
  router.post(
    '/documents/:docId/archive',
    requireAnyPermission(['customer_documents.manage', 'customers.update']),
    archiveCustomerDocumentController,
  );
  router.get(
    '/documents/:docId/download-url',
    requireAnyPermission(['customer_documents.read', 'customer_documents.manage', 'customers.read']),
    getCustomerDocumentDownloadUrlController,
  );

  // Core Customer CRUD & Status / Archive / Restore
  router.get('/', requirePermission('customers.read'), listCustomersController);
  router.post('/', requirePermission('customers.create'), createCustomerController);
  router.post('/convert-lead/:leadId', requirePermission('customers.create'), convertLeadController);
  router.post(
    '/:customerId/status',
    requireAnyPermission(['customers.update', 'customers.settings.manage']),
    changeCustomerStatusController,
  );
  router.post(
    '/:customerId/archive',
    requireAnyPermission(['customers.delete', 'customers.update']),
    archiveCustomerController,
  );
  router.post(
    '/:customerId/restore',
    requireAnyPermission(['customers.restore', 'customers.update']),
    restoreCustomerController,
  );
  router.get('/:customerId/addresses', requirePermission('customers.read'), listAddressesController);
  router.post('/addresses', requireAnyPermission(['customers.update', 'customers.create']), createAddressController);

  // Contacts
  router.get('/contacts', requirePermission('customers.read'), listContactsController);
  router.post('/contacts', requireAnyPermission(['customer_contacts.manage', 'customers.create']), createContactController);
  router.post(
    '/contacts/:contactId/set-primary',
    requireAnyPermission(['customer_contacts.manage', 'customers.update']),
    setPrimaryContactController,
  );
  router.post(
    '/contacts/:contactId/archive',
    requireAnyPermission(['customer_contacts.manage', 'customers.update']),
    archiveContactController,
  );

  // Sites & Buildings
  router.get('/sites', requirePermission('sites.read'), listSitesController);
  router.get(
    '/sites/:siteId',
    requireAnyPermission(['sites.read', 'tasks.read', 'amc.read']),
    getSiteDetailController,
  );
  router.post('/sites', requirePermission('sites.create'), createSiteController);
  router.post('/sites/:siteId/archive', requireAnyPermission(['sites.delete', 'sites.update']), archiveSiteController);
  router.post('/sites/:siteId/restore', requireAnyPermission(['customers.restore', 'sites.update']), restoreSiteController);

  // Elevators & Service History
  router.get('/elevators', requirePermission('elevators.read'), listElevatorsController);
  router.get(
    '/elevators/:elevatorId',
    requireAnyPermission(['elevators.read', 'tasks.read', 'amc.read']),
    getElevatorDetailController,
  );
  router.post('/elevators', requirePermission('elevators.create'), createElevatorController);
  router.get('/service-history', requirePermission('elevators.read'), listServiceHistoryController);
  router.post('/service-history', requirePermission('elevators.create'), createServiceHistoryController);

  // Customer 360°
  router.get('/:customerId/profile', requirePermission('customers.read'), getCustomer360Controller);

  return router;
}
