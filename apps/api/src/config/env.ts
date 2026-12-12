import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: z
    .string()
    .trim()
    .min(1)
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (url) => url.startsWith('postgres://') || url.startsWith('postgresql://'),
      'DATABASE_URL must be a valid PostgreSQL connection string',
    ),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
  API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(1000),
  SESSION_COOKIE_NAME: z.string().trim().min(1).default('revotek_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
  MOBILE_ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(120),
  MOBILE_REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  SEED_ADMIN_EMAIL: z.string().trim().optional().default(''),
  SEED_ADMIN_PASSWORD: z.string().optional().default(''),
  SEED_ADMIN_NAME: z.string().trim().default('Revotek CEO Admin'),
  CLOUDINARY_CLOUD_NAME: z.string().trim().optional().default(''),
  CLOUDINARY_API_KEY: z.string().trim().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().trim().optional().default(''),
  CLOUDINARY_UPLOAD_FOLDER: z.string().trim().default('revotek-erp'),
  APP_WEB_URL: z.string().trim().optional().default(''),
  SMTP_HOST: z.string().trim().optional().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((value) => value.toLowerCase() === 'true'),
  SMTP_USER: z.string().trim().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM_NAME: z.string().trim().default('Revotek Elevators'),
  SMTP_FROM_EMAIL: z.string().trim().optional().default(''),
  SMTP_FROM: z.string().trim().optional().default(''),
  RESET_OTP_EXPIRY_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
  RESET_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
  WHATSAPP_API_URL: z.string().trim().optional().default(''),
  WHATSAPP_ACCESS_TOKEN: z.string().trim().optional().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().trim().optional().default(''),
  SMS_PROVIDER_URL: z.string().trim().optional().default(''),
  SMS_API_KEY: z.string().trim().optional().default(''),
  SMS_FROM: z.string().trim().optional().default(''),
  TWILIO_ACCOUNT_SID: z.string().trim().optional().default(''),
  TWILIO_AUTH_TOKEN: z.string().trim().optional().default(''),
  TWILIO_FROM: z.string().trim().optional().default(''),
  VAPID_PUBLIC_KEY: z.string().trim().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().trim().optional().default(''),
  VAPID_SUBJECT: z.string().trim().optional().default('mailto:support@revotek.in'),
  MOBILE_PUSH_WEBHOOK_URL: z.string().trim().optional().default(''),
  MOBILE_PUSH_API_KEY: z.string().trim().optional().default(''),
  EXPO_ACCESS_TOKEN: z.string().trim().optional().default(''),
  NOTIFICATION_WEBHOOK_SECRET: z.string().trim().optional().default(''),
  TRUST_PROXY: z.string().trim().optional().default(''),
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: NodeJS.ProcessEnv): AppEnv {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return result.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
