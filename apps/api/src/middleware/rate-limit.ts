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
    skip: () => env.NODE_ENV === 'test',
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
