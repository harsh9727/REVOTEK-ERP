import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import { getAuthContext } from '../modules/auth/auth.context.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { ForbiddenError, UnauthorizedError } from '../shared/errors/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const env = getEnv();
    const authHeader = req.header('authorization');
    let rawToken: string | undefined;
    let authScheme: 'cookie' | 'bearer' = 'cookie';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice(7).trim();
      authScheme = 'bearer';
    } else if (req.cookies && typeof req.cookies[env.SESSION_COOKIE_NAME] === 'string') {
      rawToken = req.cookies[env.SESSION_COOKIE_NAME];
      authScheme = 'cookie';
    }

    if (!rawToken) {
      throw new UnauthorizedError('Authentication required');
    }

    const tokenHash = hashSessionToken(rawToken);
    const sessionContext = await authRepository.findActiveSessionContext(tokenHash);
    if (!sessionContext) {
      throw new UnauthorizedError('Session is invalid or expired');
    }

    if (sessionContext.user.status !== 'active') {
      throw new UnauthorizedError('Your account is inactive or locked');
    }

    if (authScheme === 'cookie' && !SAFE_METHODS.has(req.method.toUpperCase())) {
      const csrfHeader = req.header('x-csrf-token');
      if (!csrfHeader || csrfHeader !== sessionContext.csrfToken) {
        throw new ForbiddenError('Invalid or missing CSRF token');
      }
    }

    const { setAuthContext } = await import('../modules/auth/auth.context.js');
    setAuthContext(req, { ...sessionContext, authScheme });
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(permissionCode: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = getAuthContext(req);
    if (!auth) {
      next(new UnauthorizedError());
      return;
    }

    const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin');
    if (isSuperAdmin || auth.permissions.includes(permissionCode)) {
      next();
      return;
    }

    next(new ForbiddenError(`Missing required permission: ${permissionCode}`));
  };
}

export function requireAnyPermission(permissionCodes: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = getAuthContext(req);
    if (!auth) {
      next(new UnauthorizedError());
      return;
    }

    const isSuperAdmin = auth.roles.some((r) => r.code === 'ceo_super_admin');
    if (isSuperAdmin || permissionCodes.some((code) => auth.permissions.includes(code))) {
      next();
      return;
    }

    next(new ForbiddenError(`Missing required permission: ${permissionCodes.join(' or ')}`));
  };
}
