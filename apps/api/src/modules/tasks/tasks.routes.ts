import { Router } from 'express';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import {
  addTaskAttachmentController,
  addTaskCommentController,
  archiveTaskController,
  assignTaskController,
  changeTaskStatusController,
  createTaskController,
  getTaskDetailController,
  listTasksController,
  updateTaskController,
} from './tasks.controller.js';

export function createTasksRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requirePermission('tasks.read'), listTasksController);
  router.post('/', requirePermission('tasks.create'), createTaskController);
  router.get('/:taskId', requirePermission('tasks.read'), getTaskDetailController);
  router.patch('/:taskId', requirePermission('tasks.update'), updateTaskController);
  router.post('/:taskId/status', requirePermission('tasks.update'), changeTaskStatusController);
  router.post('/:taskId/assign', requirePermission('tasks.assign'), assignTaskController);
  router.post('/:taskId/comments', requirePermission('tasks.update'), addTaskCommentController);
  router.post('/:taskId/attachments', requirePermission('tasks.update'), addTaskAttachmentController);
  router.post('/:taskId/archive', requirePermission('tasks.update'), archiveTaskController);

  return router;
}
