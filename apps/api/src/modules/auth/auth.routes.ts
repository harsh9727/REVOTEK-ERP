import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { getEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { getRequestId } from '../../shared/http/request-context.js';
import {
  changePasswordController,
  forgotPasswordController,
  loginController,
  logoutController,
  meController,
  resendResetOtpController,
  resetPasswordController,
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

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    keyGenerator: (req) => {
      const body = req.body as { email?: unknown } | undefined;
      const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
      return email ? `login:${email}:${req.ip ?? 'unknown'}` : `ip:${req.ip ?? 'unknown'}`;
    },
    handler: rateLimitHandler(
      'LOGIN_RATE_LIMIT',
      'Too many login attempts. Please wait 15 minutes and try again.',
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

  router.post('/login', loginLimiter, loginController);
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
  router.get('/me', requireAuth, meController);
  router.post('/change-password', requireAuth, changePasswordController);

  return router;
}
