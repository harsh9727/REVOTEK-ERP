import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { getEnv } from '../config/env.js';
import { getRequestId } from '../shared/http/request-context.js';

export function createApiRateLimiter(): RequestHandler {
  const env = getEnv();
  return rateLimit({
    windowMs: env.API_RATE_LIMIT_WINDOW_MS,
    max: env.API_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test' && process.env.ENABLE_RATE_LIMIT_IN_TEST !== 'true',
    keyGenerator: (req) => {
      const authHeader = req.headers.authorization;
      const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const cookieToken =
        typeof req.cookies?.[env.SESSION_COOKIE_NAME] === 'string'
          ? (req.cookies[env.SESSION_COOKIE_NAME] as string)
          : '';
      const token = bearer || cookieToken;
      if (token) {
        const digest = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
        return `sess:${digest}`;
      }
      return `ip:${req.ip ?? 'unknown'}`;
    },
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later.',
        },
        meta: {
          requestId: getRequestId(req),
        },
      });
    },
  });
}
