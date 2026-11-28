import type { NextFunction, Request, Response } from 'express';
import {
  adminResetPasswordSchema,
  createUserInputSchema,
  listUsersQuerySchema,
  updateUserInputSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { usersService } from './users.service.js';

const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

export async function listUsersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listUsersQuerySchema.parse(req.query);
    const result = await usersService.listUsers(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = userIdParamSchema.parse(req.params);
    const user = await usersService.getUserById(userId);
    sendSuccess(req, res, user);
  } catch (err) {
    next(err);
  }
}

export async function createUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const input = createUserInputSchema.parse(req.body);
    const created = await usersService.createUser(input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const { userId } = userIdParamSchema.parse(req.params);
    const input = updateUserInputSchema.parse(req.body);
    const updated = await usersService.updateUser(userId, input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function archiveUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const { userId } = userIdParamSchema.parse(req.params);
    await usersService.archiveUser(userId, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, { archived: true });
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const { userId } = userIdParamSchema.parse(req.params);
    const input = adminResetPasswordSchema.parse(req.body);
    await usersService.resetUserPassword(userId, input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, { passwordReset: true });
  } catch (err) {
    next(err);
  }
}
