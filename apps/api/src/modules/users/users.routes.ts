import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  archiveUserController,
  createUserController,
  getUserController,
  listUsersController,
  resetPasswordController,
  updateUserController,
} from './users.controller.js';

export function createUsersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('users.read'), listUsersController);
  router.post('/', requirePermission('users.create'), createUserController);
  router.get('/:userId', requirePermission('users.read'), getUserController);
  router.patch('/:userId', requirePermission('users.update'), updateUserController);
  router.post('/:userId/archive', requirePermission('users.delete'), archiveUserController);
  router.post(
    '/:userId/reset-password',
    requirePermission('users.update'),
    resetPasswordController,
  );

  return router;
}
