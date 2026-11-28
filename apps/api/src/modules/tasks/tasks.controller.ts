import type { NextFunction, Request, Response } from 'express';
import {
  addTaskAttachmentSchema,
  assignTaskSchema,
  changeTaskStatusSchema,
  createTaskCommentSchema,
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { tasksService } from './tasks.service.js';

const taskIdSchema = z.object({ taskId: z.string().uuid('Invalid task ID') });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listTasksController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listTasksQuerySchema.parse(req.query);
    const result = await tasksService.listTasks(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getTaskDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    sendSuccess(req, res, await tasksService.getTaskDetail(taskId));
  } catch (err) {
    next(err);
  }
}

export async function createTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.createTask(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = updateTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.updateTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function changeTaskStatusController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = changeTaskStatusSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.changeStatus(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function assignTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = assignTaskSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.assignTask(taskId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function addTaskCommentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = createTaskCommentSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addComment(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function addTaskAttachmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    const input = addTaskAttachmentSchema.parse(req.body);
    sendSuccess(req, res, await tasksService.addAttachment(taskId, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function archiveTaskController(req: Request, res: Response, next: NextFunction) {
  try {
    const { taskId } = taskIdSchema.parse(req.params);
    await tasksService.archiveTask(taskId, getActorMeta(req));
    sendSuccess(req, res, { archived: true });
  } catch (err) {
    next(err);
  }
}
