import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  confirmMediaUploadController,
  createUploadSignatureController,
  deleteMediaAssetController,
} from './media.controller.js';

export function createMediaRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/signature', requirePermission('media.upload'), createUploadSignatureController);
  router.post('/', requirePermission('media.upload'), confirmMediaUploadController);
  router.delete('/:mediaId', requirePermission('media.upload'), deleteMediaAssetController);

  return router;
}
