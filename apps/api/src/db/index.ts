import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { getEnv } from '../config/env.js';
import { getLogger } from '../shared/logger/logger.js';
import * as schema from './schema/index.js';

let poolInstance: Pool | null = null;
let dbInstance: NodePgDatabase<typeof schema> | null = null;

function getPool(): Pool {
  if (!poolInstance) {
    const env = getEnv();
    poolInstance = new Pool({
      connectionString: env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 3_000,
      statement_timeout: 30_000,
    });
    poolInstance.on('error', (err) => {
      getLogger().error({ err }, 'Unexpected PostgreSQL pool error');
    });
  }
  return poolInstance;
}

export function getDb(): NodePgDatabase<typeof schema> {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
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
    dbInstance = null;
  }
}
