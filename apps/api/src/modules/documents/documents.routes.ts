import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createDocumentController,
  downloadDocumentPdfController,
  getDocumentController,
  listDocumentsController,
  updateDocumentStatusController,
} from './documents.controller.js';

export function createDocumentsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('documents.read'), listDocumentsController);
  router.post('/', requirePermission('documents.create'), createDocumentController);
  router.get('/:documentId', requirePermission('documents.read'), getDocumentController);
  router.post('/:documentId/status', requirePermission('documents.create'), updateDocumentStatusController);
  router.get('/:documentId/pdf', requirePermission('documents.read'), downloadDocumentPdfController);

  return router;
}
