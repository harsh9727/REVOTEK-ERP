import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createRoleController,
  listPermissionsController,
  listRolesController,
  updateRoleController,
} from './roles.controller.js';

export function createRolesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('roles.read'), listRolesController);
  router.get('/permissions', requirePermission('roles.read'), listPermissionsController);
  router.post('/', requirePermission('roles.create'), createRoleController);
  router.patch('/:roleId', requirePermission('roles.update'), updateRoleController);

  return router;
}
