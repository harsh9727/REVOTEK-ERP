import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createUploadSignatureController,
  deleteMediaAssetController,
  getMediaSignedUrlController,
  listMediaAssetsController,
  registerMediaAssetController,
} from './media.controller.js';

export function createMediaRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.post('/signature', requirePermission('media.upload'), createUploadSignatureController);
  router.post('/', requirePermission('media.upload'), registerMediaAssetController);
  router.get(
    '/',
    requireAnyPermission([
      'media.read',
      'media.upload',
      'employees.read',
      'customers.read',
      'tasks.read',
      'dms.read',
      'settings.read',
      'finance.read',
      'purchases.read',
      'inventory.read',
      'amc.read',
    ]),
    listMediaAssetsController,
  );
  router.get('/:mediaId/signed-url', getMediaSignedUrlController);
  router.delete('/:mediaId', deleteMediaAssetController);

  return router;
}
