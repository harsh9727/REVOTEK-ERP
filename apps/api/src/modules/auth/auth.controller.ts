import type { NextFunction, Request, Response } from 'express';
import {
  authClientTypeSchema,
  changePasswordInputSchema,
  forgotPasswordInputSchema,
  loginInputSchema,
  refreshTokenInputSchema,
  resetPasswordInputSchema,
  verifyResetOtpInputSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from './auth.context.js';
import { authRepository } from './auth.repository.js';
import { authService } from './auth.service.js';

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = loginInputSchema.parse(req.body);
    const headerClient = req.header('x-client-type');
    const parsedHeaderClient = headerClient
      ? authClientTypeSchema.safeParse(headerClient).data
      : undefined;
    const result = await authService.login(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
      clientTypeOverride: parsedHeaderClient,
    });

    if (result.clientType === 'web') {
      const env = getEnv();
      res.cookie(env.SESSION_COOKIE_NAME, result.rawSessionToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: env.NODE_ENV === 'production' || env.NODE_ENV === 'staging',
        expires: result.expiresAt,
        path: '/',
      });
    }

    sendSuccess(req, res, result.summary, 200);
  } catch (err) {
    next(err);
  }
}

export async function refreshTokenController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = refreshTokenInputSchema.parse(req.body);
    const result = await authService.refreshMobileSession(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, result, 200);
  } catch (err) {
    next(err);
  }
}

export async function listMySessionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const sessions = await authService.listMySessions(auth.user.id, auth.sessionId);
    sendSuccess(req, res, sessions, 200);
  } catch (err) {
    next(err);
  }
}

export async function revokeMySessionController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(req.params);
    await authService.revokeMySession(sessionId, auth.user.id, auth.user.email, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, { revoked: true }, 200);
  } catch (err) {
    next(err);
  }
}

export async function logoutAllController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    await authService.logoutAll(auth.user.id, auth.user.email, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    const env = getEnv();
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    sendSuccess(req, res, { loggedOutAll: true }, 200);
  } catch (err) {
    next(err);
  }
}

export async function logoutController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) {
      throw new UnauthorizedError();
    }

    await authService.logout(auth.sessionId, auth.user.id, auth.user.email, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });

    const env = getEnv();
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    sendSuccess(req, res, { loggedOut: true }, 200);
  } catch (err) {
    next(err);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction): Promise<void> {
  const auth = getAuthContext(req);
  if (!auth) {
    next(new UnauthorizedError());
    return;
  }

  const employee =
    auth.employee !== undefined
      ? auth.employee
      : await authRepository.findEmployeeSummaryByUserId(auth.user.id).catch(() => null);

  sendSuccess(req, res, {
    ...auth.user,
    roles: auth.roles,
    permissions: auth.permissions,
    csrfToken: auth.csrfToken,
    employee,
  });
}

export async function changePasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) {
      throw new UnauthorizedError();
    }

    const input = changePasswordInputSchema.parse(req.body);
    await authService.changePassword(auth.user.id, input, {
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });

    const env = getEnv();
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    sendSuccess(req, res, { passwordChanged: true }, 200);
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = forgotPasswordInputSchema.parse(req.body);
    const result = await authService.requestPasswordReset(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, result, 200);
  } catch (err) {
    next(err);
  }
}

export async function resendResetOtpController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = forgotPasswordInputSchema.parse(req.body);
    const result = await authService.resendPasswordResetOtp(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, result, 200);
  } catch (err) {
    next(err);
  }
}

export async function verifyResetOtpController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = verifyResetOtpInputSchema.parse(req.body);
    const result = await authService.verifyResetOtp(input, {
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, result, 200);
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
    const input = resetPasswordInputSchema.parse(req.body);
    const result = await authService.resetPassword(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });
    const env = getEnv();
    res.clearCookie(env.SESSION_COOKIE_NAME, { path: '/' });
    sendSuccess(req, res, result, 200);
  } catch (err) {
    next(err);
  }
}
