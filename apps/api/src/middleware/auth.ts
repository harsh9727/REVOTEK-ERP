import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getEnv } from '../config/env.js';
import {
  adminSecurityService,
  DEFAULT_SECURITY_POLICY,
} from '../modules/admin/admin-security.service.js';
import { getAuthContext, setAuthContext } from '../modules/auth/auth.context.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { ForbiddenError, UnauthorizedError } from '../shared/errors/app-error.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const MUST_CHANGE_ALLOWED_PATHS = [
  '/api/v1/auth/me',
  '/api/v1/auth/logout',
  '/api/v1/auth/logout-all',
  '/api/v1/auth/sessions',
  '/api/v1/auth/change-password',
  '/api/v1/admin/public-config',
];

function timingSafeStringEquals(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, 'utf8');
  const rightBuf = Buffer.from(right, 'utf8');
  if (leftBuf.length === 0 || leftBuf.length !== rightBuf.length) {
    return false;
  }
  return timingSafeEqual(leftBuf, rightBuf);
}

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
      if (!csrfHeader || !timingSafeStringEquals(csrfHeader, sessionContext.csrfToken)) {
        throw new ForbiddenError('Invalid or missing CSRF token');
      }
    }

    const policy = await adminSecurityService
      .getSecurityPolicy()
      .catch(() => DEFAULT_SECURITY_POLICY);

    if (sessionContext.sessionLastSeenAt) {
      const idleMs = Date.now() - new Date(sessionContext.sessionLastSeenAt).getTime();
      const timeoutMs = policy.sessionTimeoutMinutes * 60_000;
      if (idleMs > timeoutMs) {
        const hasValidRefreshWindow =
          authScheme === 'bearer' &&
          sessionContext.sessionRefreshExpiresAt &&
          new Date(sessionContext.sessionRefreshExpiresAt).getTime() > Date.now();
        if (!hasValidRefreshWindow) {
          await authRepository.revokeSessionById(sessionContext.sessionId).catch(() => {});
        }
        throw new UnauthorizedError('Session expired due to inactivity');
      }
      if (idleMs > 60_000) {
        void authRepository.touchSessionLastSeen(sessionContext.sessionId).catch(() => {});
      }
    }

    if (sessionContext.user.mustChangePassword && policy.enforceMustChangePassword) {
      const reqPath = req.originalUrl.split('?')[0] ?? '';
      const isAllowed = MUST_CHANGE_ALLOWED_PATHS.some((p) => reqPath.startsWith(p));
      if (!isAllowed) {
        throw new ForbiddenError('Password change required before accessing ERP modules');
      }
    }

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
