import { z } from 'zod';

const clientEnvSchema = z.object({
  VITE_API_BASE_URL: z.string().trim().min(1).default('/api/v1'),
  VITE_APP_NAME: z.string().trim().min(1).default('Revotek Elevators ERP'),
});

export const clientEnv = clientEnvSchema.parse({
  VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  VITE_APP_NAME: import.meta.env.VITE_APP_NAME,
});
