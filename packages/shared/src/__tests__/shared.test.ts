import { describe, expect, it } from 'vitest';
import { APP_CONSTANTS, healthStatusSchema, paginationQuerySchema } from '../index.js';

describe('shared schemas', () => {
  it('applies default pagination values', () => {
    const parsed = paginationQuerySchema.parse({});
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(APP_CONSTANTS.defaultPageSize);
    expect(parsed.sortOrder).toBe('desc');
  });

  it('rejects pageSize exceeding maxPageSize', () => {
    const result = paginationQuerySchema.safeParse({ pageSize: 500 });
    expect(result.success).toBe(false);
  });

  it('validates health status payload', () => {
    const payload = {
      status: 'ok',
      service: 'revotek-erp-api',
      version: '0.1.0',
      environment: 'test',
      timestamp: new Date().toISOString(),
      uptimeSeconds: 12.4,
      database: {
        status: 'connected',
        latencyMs: 3,
      },
    };
    expect(healthStatusSchema.parse(payload)).toEqual(payload);
  });
});
