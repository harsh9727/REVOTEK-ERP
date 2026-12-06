import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  createRoleController,
  deleteRoleController,
  duplicateRoleController,
  getRoleDetailController,
  listPermissionsController,
  listRolesController,
  updateRoleController,
} from './roles.controller.js';

export function createRolesRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('roles.read'), listRolesController);
  router.get('/permissions', requirePermission('roles.read'), listPermissionsController);
  router.get('/:roleId', requirePermission('roles.read'), getRoleDetailController);
  router.post('/', requirePermission('roles.create'), createRoleController);
  router.post('/:roleId/duplicate', requirePermission('roles.create'), duplicateRoleController);
  router.patch('/:roleId', requirePermission('roles.update'), updateRoleController);
  router.delete('/:roleId', requirePermission('roles.delete'), deleteRoleController);

  return router;
}
