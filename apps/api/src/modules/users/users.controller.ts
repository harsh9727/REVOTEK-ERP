import type { NextFunction, Request, Response } from 'express';
import {
  adminResetPasswordSchema,
  createUserInputSchema,
  listUsersQuerySchema,
  suspendUserInputSchema,
  updateUserInputSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { sanitizeDownloadFilename } from '../../shared/utils/csv.js';
import { getAuthContext } from '../auth/auth.context.js';
import { usersService, type UserActorMeta } from './users.service.js';

const userIdParamSchema = z.object({
  userId: z.string().uuid('Invalid user ID'),
});

function extractMeta(req: Request): UserActorMeta {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    actorRoleCodes: auth.roles.map((r) => r.code),
    actorPermissions: auth.permissions,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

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

export async function listUnlinkedEmployeesController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rows = await usersService.listUnlinkedEmployees();
    sendSuccess(_req, res, rows);
  } catch (err) {
    next(err);
  }
}

export async function exportUsersController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = listUsersQuerySchema.parse(req.query);
    const format = z.enum(['csv', 'xlsx']).default('xlsx').parse(req.query.format ?? 'xlsx');
    const file = await usersService.exportUsers(query, format);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(file.fileName, 'users-export')}"`,
    );
    res.status(200).send(file.buffer);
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
    const user = await usersService.getUserById(userId, true);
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
    const meta = extractMeta(req);
    const input = createUserInputSchema.parse(req.body);
    const created = await usersService.createUser(input, meta);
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
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    const input = updateUserInputSchema.parse(req.body);
    const updated = await usersService.updateUser(userId, input, meta);
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function unlockUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.unlockUser(userId, meta));
  } catch (err) {
    next(err);
  }
}

export async function suspendUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    const { reason } = suspendUserInputSchema.parse(req.body);
    sendSuccess(req, res, await usersService.suspendUser(userId, reason, meta));
  } catch (err) {
    next(err);
  }
}

export async function reactivateUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.reactivateUser(userId, meta));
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
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    await usersService.archiveUser(userId, meta);
    sendSuccess(req, res, { archived: true });
  } catch (err) {
    next(err);
  }
}

export async function restoreUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.restoreUser(userId, meta));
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
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    const input = adminResetPasswordSchema.parse(req.body);
    await usersService.resetUserPassword(userId, input, meta);
    sendSuccess(req, res, { passwordReset: true });
  } catch (err) {
    next(err);
  }
}

export async function inviteUserController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.sendInvitation(userId, meta));
  } catch (err) {
    next(err);
  }
}

export async function revokeInviteController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.revokeInvitation(userId, meta));
  } catch (err) {
    next(err);
  }
}

export async function revokeUserSessionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = extractMeta(req);
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.revokeSessions(userId, meta));
  } catch (err) {
    next(err);
  }
}

export async function getUserSessionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.getUserSessions(userId));
  } catch (err) {
    next(err);
  }
}

export async function getUserLoginHistoryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.getUserLoginHistory(userId));
  } catch (err) {
    next(err);
  }
}

export async function getUserActivityController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { userId } = userIdParamSchema.parse(req.params);
    sendSuccess(req, res, await usersService.getUserActivity(userId));
  } catch (err) {
    next(err);
  }
}
