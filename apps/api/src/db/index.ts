import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { getEnv } from '../config/env.js';
import * as schema from './schema/index.js';

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!poolInstance) {
    const env = getEnv();
    poolInstance = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 3_000,
    });
  }
  return poolInstance;
}

export function getDb() {
  return drizzle(getPool(), { schema });
}

export interface DatabaseHealthResult {
  status: 'connected' | 'disconnected';
  latencyMs: number | null;
}

export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  const startedAt = performance.now();
  try {
    const db = getDb();
    await db.execute(sql`SELECT 1`);
    return {
      status: 'connected',
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch {
    return {
      status: 'disconnected',
      latencyMs: null,
    };
  }
}

export async function closeDatabase(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
