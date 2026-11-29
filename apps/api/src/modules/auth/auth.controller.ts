import type { NextFunction, Request, Response } from 'express';
import {
  changePasswordInputSchema,
  forgotPasswordInputSchema,
  loginInputSchema,
  resetPasswordInputSchema,
  verifyResetOtpInputSchema,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from './auth.context.js';
import { authService } from './auth.service.js';

export async function loginController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = loginInputSchema.parse(req.body);
    const result = await authService.login(input, {
      ipAddress: req.ip ?? null,
      userAgent: req.header('user-agent') ?? null,
      requestId: getRequestId(req),
    });

    const env = getEnv();
    res.cookie(env.SESSION_COOKIE_NAME, result.rawSessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production' || env.NODE_ENV === 'staging',
      expires: result.expiresAt,
      path: '/',
    });

    sendSuccess(req, res, result.summary, 200);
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

export function meController(req: Request, res: Response, next: NextFunction): void {
  const auth = getAuthContext(req);
  if (!auth) {
    next(new UnauthorizedError());
    return;
  }

  sendSuccess(req, res, {
    ...auth.user,
    roles: auth.roles,
    permissions: auth.permissions,
    csrfToken: auth.csrfToken,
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
