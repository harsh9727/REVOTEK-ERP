import { APP_CONSTANTS, type HealthStatus } from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { checkDatabaseHealth } from '../../db/index.js';

export async function getHealthStatus(): Promise<HealthStatus> {
  const env = getEnv();
  const dbHealth = await checkDatabaseHealth();

  return {
    status: dbHealth.status === 'connected' ? 'ok' : 'degraded',
    service: `${APP_CONSTANTS.companyName} ERP API`,
    version: '0.1.0',
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime() * 100) / 100,
    database: dbHealth,
  };
}
