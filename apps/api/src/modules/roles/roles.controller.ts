import type { NextFunction, Request, Response } from 'express';
import { createRoleInputSchema, updateRoleInputSchema } from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { rolesService } from './roles.service.js';

const roleIdParamSchema = z.object({
  roleId: z.string().uuid('Invalid role ID'),
});

export async function listRolesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const roles = await rolesService.listRoles();
    sendSuccess(req, res, roles);
  } catch (err) {
    next(err);
  }
}

export async function listPermissionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const permissions = await rolesService.listPermissions();
    sendSuccess(req, res, permissions);
  } catch (err) {
    next(err);
  }
}

export async function createRoleController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const input = createRoleInputSchema.parse(req.body);
    const created = await rolesService.createRole(input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateRoleController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const { roleId } = roleIdParamSchema.parse(req.params);
    const input = updateRoleInputSchema.parse(req.body);
    const updated = await rolesService.updateRole(roleId, input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}
