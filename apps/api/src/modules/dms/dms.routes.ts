import { Router } from 'express';
import {
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from '../../middleware/auth.js';
import {
  approveDmsDocumentController,
  archiveDmsDocumentController,
  archiveDmsFolderController,
  bulkDmsZipController,
  cleanupDmsOrphansController,
  createDmsCategoryController,
  createDmsDocumentController,
  createDmsFolderController,
  createDmsShareController,
  deleteDmsDocumentController,
  downloadDmsReportPdfController,
  getDmsDashboardController,
  getDmsDocumentController,
  getDmsDownloadUrlController,
  getDmsReportsController,
  getDmsSettingsController,
  getDmsVersionDownloadUrlController,
  listDmsActivityController,
  listDmsCategoriesController,
  listDmsDocumentsController,
  listDmsFoldersController,
  listDmsOrphansController,
  moveDmsDocumentController,
  rejectDmsDocumentController,
  requestDmsChangesController,
  restoreDmsDocumentController,
  restoreDmsVersionController,
  revokeDmsPermissionController,
  revokeDmsShareController,
  setDmsLegalHoldController,
  submitDmsApprovalController,
  syncDmsExpiryController,
  toggleDmsFavoriteController,
  updateDmsCategoryController,
  updateDmsDocumentController,
  updateDmsFolderController,
  updateDmsSettingsController,
  uploadDmsVersionController,
  upsertDmsPermissionController,
} from './dms.controller.js';

export function createDmsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Dashboard, Activity, Reports, Storage & Settings
  router.get('/dashboard', requireAnyPermission(['dms.read', 'documents.read']), getDmsDashboardController);
  router.get('/activity', requireAnyPermission(['dms.read', 'documents.read']), listDmsActivityController);
  router.get('/reports', requireAnyPermission(['dms.read', 'documents.read']), getDmsReportsController);
  router.get('/reports/pdf', requireAnyPermission(['dms.export', 'dms.read', 'documents.export']), downloadDmsReportPdfController);
  router.get('/settings', requireAnyPermission(['dms.read', 'dms.settings.manage']), getDmsSettingsController);
  router.put('/settings', requirePermission('dms.settings.manage'), updateDmsSettingsController);
  router.post('/expiry/sync', requireAnyPermission(['notifications.sync', 'dms.settings.manage']), syncDmsExpiryController);
  router.get('/storage/orphans', requirePermission('dms.settings.manage'), listDmsOrphansController);
  router.post('/storage/cleanup', requireAnyPermission(['media.delete', 'dms.settings.manage']), cleanupDmsOrphansController);

  // Categories & Folders
  router.get('/categories', requireAnyPermission(['dms.read', 'documents.read']), listDmsCategoriesController);
  router.post('/categories', requirePermission('dms.categories.manage'), createDmsCategoryController);
  router.patch('/categories/:categoryId', requirePermission('dms.categories.manage'), updateDmsCategoryController);
  router.get('/folders', requireAnyPermission(['dms.read', 'documents.read']), listDmsFoldersController);
  router.post('/folders', requireAnyPermission(['dms.folders.manage', 'dms.create']), createDmsFolderController);
  router.patch('/folders/:folderId', requireAnyPermission(['dms.folders.manage', 'dms.update']), updateDmsFolderController);
  router.post('/folders/:folderId/archive', requirePermission('dms.folders.manage'), archiveDmsFolderController);

  // Bulk ZIP Download
  router.post('/documents/bulk-zip', requireAnyPermission(['dms.export', 'dms.read']), bulkDmsZipController);

  // Document CRUD & Lifecycle
  router.get('/documents', requireAnyPermission(['dms.read', 'documents.read']), listDmsDocumentsController);
  router.post('/documents', requireAnyPermission(['dms.create', 'media.upload']), createDmsDocumentController);
  router.get('/documents/:docId', requireAnyPermission(['dms.read', 'documents.read']), getDmsDocumentController);
  router.patch('/documents/:docId', requireAnyPermission(['dms.update', 'dms.create']), updateDmsDocumentController);
  router.delete('/documents/:docId', requirePermission('dms.delete'), deleteDmsDocumentController);

  router.get('/documents/:docId/download-url', requireAnyPermission(['dms.read', 'documents.read']), getDmsDownloadUrlController);
  router.post('/documents/:docId/favorite', requireAnyPermission(['dms.read', 'documents.read']), toggleDmsFavoriteController);
  router.post('/documents/:docId/move', requireAnyPermission(['dms.update', 'dms.folders.manage']), moveDmsDocumentController);

  // Immutable Versioning
  router.post('/documents/:docId/versions', requireAnyPermission(['dms.create', 'dms.update']), uploadDmsVersionController);
  router.get('/documents/:docId/versions/:versionId/download-url', requireAnyPermission(['dms.read', 'documents.read']), getDmsVersionDownloadUrlController);
  router.post('/documents/:docId/versions/:versionId/restore', requireAnyPermission(['dms.update', 'dms.approve']), restoreDmsVersionController);

  // Approval Workflow
  router.post('/documents/:docId/submit-approval', requireAnyPermission(['dms.create', 'dms.update']), submitDmsApprovalController);
  router.post('/documents/:docId/approve', requirePermission('dms.approve'), approveDmsDocumentController);
  router.post('/documents/:docId/reject', requirePermission('dms.approve'), rejectDmsDocumentController);
  router.post('/documents/:docId/request-changes', requirePermission('dms.approve'), requestDmsChangesController);

  // Archive & Retention
  router.post('/documents/:docId/archive', requirePermission('dms.archive'), archiveDmsDocumentController);
  router.post('/documents/:docId/restore', requireAnyPermission(['dms.archive', 'dms.retention.manage']), restoreDmsDocumentController);
  router.post('/documents/:docId/legal-hold', requirePermission('dms.retention.manage'), setDmsLegalHoldController);

  // Access Control & Sharing
  router.post('/documents/:docId/permissions', requirePermission('dms.share'), upsertDmsPermissionController);
  router.delete('/permissions/:permId', requirePermission('dms.share'), revokeDmsPermissionController);
  router.post('/documents/:docId/shares', requirePermission('dms.share'), createDmsShareController);
  router.post('/shares/:shareId/revoke', requirePermission('dms.share'), revokeDmsShareController);

  return router;
}
