import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';

describe('Stage 1 Security Boundaries & Production Readiness', () => {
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

    const roHash = hashSessionToken('ro-audit-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== roHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-ro',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'auditor@revotek.in',
          fullName: 'External Auditor',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: 'r-ro', code: 'readonly_user', name: 'Read-only User' }],
        permissions: [
          'dashboard.read',
          'inventory.read',
          'purchases.read',
          'finance.read',
          'expenses.read',
          'payroll.read',
          'settings.read',
          'audit_logs.read',
        ],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated access across every protected ERP module endpoint', async () => {
    const app = createApp();
    const endpoints = [
      '/api/v1/dashboard/overview',
      '/api/v1/hr/employees',
      '/api/v1/attendance/records',
      '/api/v1/tasks',
      '/api/v1/crm/leads',
      '/api/v1/customers',
      '/api/v1/documents',
      '/api/v1/amc/contracts',
      '/api/v1/inventory/items',
      '/api/v1/purchases/orders',
      '/api/v1/payroll/runs',
      '/api/v1/finance/expenses',
      '/api/v1/notifications',
      '/api/v1/reports/hr',
      '/api/v1/admin/audit-logs',
    ];

    for (const path of endpoints) {
      const res = await request(app).get(path);
      expect(res.status, `Expected 401 for ${path}`).toBe(401);
    }
  });

  it('blocks write operations for readonly_user across operational & admin modules', async () => {
    const app = createApp();
    const mutations: Array<{ method: 'post' | 'patch'; path: string }> = [
      { method: 'post', path: '/api/v1/inventory/movements' },
      { method: 'post', path: '/api/v1/purchases/orders' },
      { method: 'post', path: '/api/v1/payroll/runs' },
      { method: 'post', path: '/api/v1/finance/expenses' },
      { method: 'patch', path: '/api/v1/admin/company-settings' },
    ];

    for (const m of mutations) {
      const res = await request(app)
        [m.method](m.path)
        .set('Authorization', 'Bearer ro-audit-token')
        .send({});
      expect(res.status, `Expected 403 for ${m.method.toUpperCase()} ${m.path}`).toBe(403);
    }
  });

  it('serves complete OpenAPI spec and security/tracing response headers', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(Object.keys(res.body.paths).length).toBeGreaterThanOrEqual(20);
  });
});
