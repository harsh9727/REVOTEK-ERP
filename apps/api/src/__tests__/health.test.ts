import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseEnv, resetEnvCache } from '../config/env.js';
import * as dbModule from '../db/index.js';
import { createApp } from '../app.js';

describe('API foundation', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      LOG_LEVEL: 'silent',
    };
    resetEnvCache();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('validates required DATABASE_URL in environment config', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: '',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('returns health status with request ID and connected DB', async () => {
    vi.spyOn(dbModule, 'checkDatabaseHealth').mockResolvedValue({
      status: 'connected',
      latencyMs: 2,
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toEqual({ status: 'connected', latencyMs: 2 });
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
  });

  it('returns 503 on strict health check when database is disconnected', async () => {
    vi.spyOn(dbModule, 'checkDatabaseHealth').mockResolvedValue({
      status: 'disconnected',
      latencyMs: null,
    });

    const app = createApp();
    const res = await request(app).get('/api/v1/health?strict=true');

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('degraded');
    expect(res.body.data.database.status).toBe('disconnected');
  });

  it('returns standardized 404 payload for unknown routes', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
      },
    });
    expect(res.body.meta.requestId).toBeTruthy();
  });
});
