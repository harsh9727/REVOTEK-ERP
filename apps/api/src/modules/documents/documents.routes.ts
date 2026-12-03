import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createDocumentController,
  downloadDocumentPdfController,
  getDocumentController,
  listDocumentsController,
  updateDocumentController,
  updateDocumentStatusController,
} from './documents.controller.js';

export function createDocumentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('documents.read'), listDocumentsController);
  router.post('/', requirePermission('documents.create'), createDocumentController);
  router.get('/:documentId', requirePermission('documents.read'), getDocumentController);
  router.patch(
    '/:documentId',
    requireAnyPermission(['documents.update', 'documents.create']),
    updateDocumentController,
  );
  router.post(
    '/:documentId/status',
    requireAnyPermission(['documents.create', 'estimates.approve', 'invoices.approve']),
    updateDocumentStatusController,
  );
  router.get('/:documentId/pdf', requirePermission('documents.read'), downloadDocumentPdfController);

  return router;
}
