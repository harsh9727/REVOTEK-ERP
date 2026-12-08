import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { getRequestId } from '../../shared/http/request-context.js';
import {
  changePasswordController,
  forgotPasswordController,
  listMySessionsController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  refreshTokenController,
  resendResetOtpController,
  resetPasswordController,
  revokeMySessionController,
  verifyResetOtpController,
} from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  const env = getEnv();
  const shouldSkipRateLimit = () =>
    env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true';

  const rateLimitHandler =
    (code: string, message: string) => (req: Request, res: Response) => {
      res.status(429).json({
        success: false,
        error: {
          code,
          message,
        },
        meta: {
          requestId: getRequestId(req),
        },
      });
    };

  const extractNormalizedLoginKey = (req: Request): string => {
    const body = req.body as { identifier?: unknown; email?: unknown } | undefined;
    const raw =
      typeof body?.identifier === 'string' && body.identifier.trim()
        ? body.identifier
        : typeof body?.email === 'string'
          ? body.email
          : '';
    const normalized = raw.trim().toLowerCase();
    if (!normalized) return '';
    return createHash('sha256').update(normalized).digest('hex').slice(0, 24);
  };

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    keyGenerator: (req) => {
      const digest = extractNormalizedLoginKey(req);
      return digest ? `login:acct:${digest}` : `login:ip:${req.ip ?? 'unknown'}`;
    },
    handler: rateLimitHandler(
      'LOGIN_RATE_LIMIT',
      'Too many login attempts. Please wait 15 minutes and try again.',
    ),
  });

  const loginIpLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    keyGenerator: (req) => `login:ip-burst:${req.ip ?? 'unknown'}`,
    handler: rateLimitHandler(
      'LOGIN_RATE_LIMIT',
      'Too many login attempts from this network. Please wait 15 minutes and try again.',
    ),
  });

  const passwordResetIpLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    handler: rateLimitHandler(
      'PASSWORD_RESET_RATE_LIMIT',
      'Too many password reset requests from this network. Please wait 15 minutes and try again.',
    ),
  });

  const passwordResetEmailLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    keyGenerator: (req) => {
      const body = req.body as { email?: unknown } | undefined;
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      return email ? `email:${email}` : `ip:${req.ip ?? 'unknown'}`;
    },
    handler: rateLimitHandler(
      'PASSWORD_RESET_EMAIL_RATE_LIMIT',
      'Too many OTP requests for this email. Please wait 15 minutes and try again.',
    ),
  });

  const refreshLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    keyGenerator: (req) => {
      const body = req.body as { deviceId?: unknown } | undefined;
      const dev = typeof body?.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : '';
      return dev ? `refresh:${dev}:${req.ip ?? 'unknown'}` : `ip:${req.ip ?? 'unknown'}`;
    },
    handler: rateLimitHandler(
      'REFRESH_RATE_LIMIT',
      'Too many token refresh attempts. Please wait and sign in again.',
    ),
  });

  router.post('/login', loginIpLimiter, loginLimiter, loginController);
  router.post('/refresh', refreshLimiter, refreshTokenController);
  router.post(
    '/forgot-password',
    passwordResetIpLimiter,
    passwordResetEmailLimiter,
    forgotPasswordController,
  );
  router.post(
    '/resend-reset-otp',
    passwordResetIpLimiter,
    passwordResetEmailLimiter,
    resendResetOtpController,
  );
  router.post('/verify-reset-otp', passwordResetIpLimiter, verifyResetOtpController);
  router.post('/reset-password', passwordResetIpLimiter, resetPasswordController);
  router.post('/logout', requireAuth, logoutController);
  router.post('/logout-all', requireAuth, logoutAllController);
  router.get('/me', requireAuth, meController);
  router.get('/sessions', requireAuth, listMySessionsController);
  router.delete('/sessions/:sessionId', requireAuth, revokeMySessionController);
  router.post('/change-password', requireAuth, changePasswordController);

  return router;
}
