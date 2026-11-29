import pino from 'pino';
import { getEnv } from '../../config/env.js';

let loggerInstance: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (!loggerInstance) {
    const env = getEnv();
    loggerInstance = pino({
      level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'password',
          'passwordHash',
          'newPassword',
          'confirmPassword',
          'otp',
          'otpHash',
          'token',
          'tokenHash',
          'resetToken',
          'SMTP_PASS',
          'smtpPass',
          'CLOUDINARY_API_SECRET',
        ],
        censor: '[REDACTED]',
      },
      base: {
        service: 'revotek-erp-api',
        env: env.NODE_ENV,
      },
    });
  }
  return loggerInstance;
}
