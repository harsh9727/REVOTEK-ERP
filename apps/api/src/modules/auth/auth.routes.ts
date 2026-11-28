import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { getEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { getRequestId } from '../../shared/http/request-context.js';
import {
  changePasswordController,
  loginController,
  logoutController,
  meController,
} from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  const env = getEnv();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'LOGIN_RATE_LIMIT',
          message: 'Too many login attempts. Please wait 15 minutes and try again.',
        },
        meta: {
          requestId: getRequestId(req),
        },
      });
    },
  });

  router.post('/login', loginLimiter, loginController);
  router.post('/logout', requireAuth, logoutController);
  router.get('/me', requireAuth, meController);
  router.post('/change-password', requireAuth, changePasswordController);

  return router;
}
