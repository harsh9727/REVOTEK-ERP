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
          'WHATSAPP_ACCESS_TOKEN',
          'SMS_API_KEY',
          'TWILIO_AUTH_TOKEN',
          'VAPID_PRIVATE_KEY',
          'MOBILE_PUSH_API_KEY',
          'NOTIFICATION_WEBHOOK_SECRET',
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
