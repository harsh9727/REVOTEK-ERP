import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  archiveUserController,
  createUserController,
  exportUsersController,
  getUserActivityController,
  getUserController,
  getUserLoginHistoryController,
  getUserSessionsController,
  inviteUserController,
  listUnlinkedEmployeesController,
  listUsersController,
  reactivateUserController,
  resetPasswordController,
  restoreUserController,
  revokeInviteController,
  revokeUserSessionsController,
  suspendUserController,
  unlockUserController,
  updateUserController,
} from './users.controller.js';

export function createUsersRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('users.read'), listUsersController);
  router.get('/unlinked-employees', requirePermission('users.read'), listUnlinkedEmployeesController);
  router.get('/export', requirePermission('users.export'), exportUsersController);
  router.post('/', requirePermission('users.create'), createUserController);

  router.get('/:userId', requirePermission('users.read'), getUserController);
  router.patch('/:userId', requirePermission('users.update'), updateUserController);
  router.post('/:userId/archive', requirePermission('users.delete'), archiveUserController);
  router.post('/:userId/restore', requirePermission('users.update'), restoreUserController);
  router.post('/:userId/unlock', requirePermission('users.update'), unlockUserController);
  router.post('/:userId/suspend', requirePermission('users.update'), suspendUserController);
  router.post('/:userId/reactivate', requirePermission('users.update'), reactivateUserController);
  router.post('/:userId/reset-password', requirePermission('users.update'), resetPasswordController);
  router.post('/:userId/invite', requirePermission('users.update'), inviteUserController);
  router.post('/:userId/revoke-invite', requirePermission('users.update'), revokeInviteController);
  router.post(
    '/:userId/revoke-sessions',
    requirePermission('users.update'),
    revokeUserSessionsController,
  );
  router.get('/:userId/sessions', requirePermission('users.read'), getUserSessionsController);
  router.get(
    '/:userId/login-history',
    requirePermission('users.read'),
    getUserLoginHistoryController,
  );
  router.get('/:userId/activity', requirePermission('users.read'), getUserActivityController);

  return router;
}
