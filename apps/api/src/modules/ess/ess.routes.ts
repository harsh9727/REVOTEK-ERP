import { Router } from 'express';
import { requireAnyPermission, requireAuth } from '../../middleware/auth.js';
import {
  addEmployeeRequestCommentController,
  archiveAnnouncementController,
  cancelEmployeeRequestController,
  createAnnouncementController,
  createEmployeeRequestController,
  getAnnouncementDetailController,
  getEmployeeRequestDetailController,
  listAnnouncementsController,
  listEmployeeRequestsController,
  markAnnouncementReadController,
  publishAnnouncementController,
  reviewEmployeeRequestController,
  updateAnnouncementController,
} from './ess.controller.js';

export function createHrRequestsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', listEmployeeRequestsController);
  router.post('/', createEmployeeRequestController);
  router.get('/:requestId', getEmployeeRequestDetailController);
  router.post('/:requestId/comment', addEmployeeRequestCommentController);
  router.post('/:requestId/cancel', cancelEmployeeRequestController);
  router.post(
    '/:requestId/review',
    requireAnyPermission(['employees.update', 'hr.settings.update']),
    reviewEmployeeRequestController,
  );

  return router;
}

export function createAnnouncementsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', listAnnouncementsController);
  router.post(
    '/',
    requireAnyPermission(['employees.update', 'hr.settings.update', 'notifications.manage']),
    createAnnouncementController,
  );
  router.get('/:announcementId', getAnnouncementDetailController);
  router.post('/:announcementId/read', markAnnouncementReadController);
  router.patch(
    '/:announcementId',
    requireAnyPermission(['employees.update', 'hr.settings.update', 'notifications.manage']),
    updateAnnouncementController,
  );
  router.post(
    '/:announcementId/publish',
    requireAnyPermission(['employees.update', 'hr.settings.update', 'notifications.manage']),
    publishAnnouncementController,
  );
  router.post(
    '/:announcementId/archive',
    requireAnyPermission(['employees.update', 'hr.settings.update', 'notifications.manage']),
    archiveAnnouncementController,
  );

  return router;
}
