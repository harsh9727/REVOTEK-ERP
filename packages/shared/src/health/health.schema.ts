import { z } from 'zod';

export const healthStatusSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.string(),
  version: z.string(),
  environment: z.string(),
  timestamp: z.string(),
  uptimeSeconds: z.number(),
  database: z.object({
    status: z.enum(['connected', 'disconnected']),
    latencyMs: z.number().nullable(),
  }),
});

export type HealthStatus = z.infer<typeof healthStatusSchema>;
