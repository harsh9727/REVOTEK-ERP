import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { amcRepository, generateAmcVisitDates } from '../modules/amc/amc.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';

describe('AMC Management API', () => {
  const originalEnv = process.env;
  const contractId = '77777777-7777-4777-8777-777777777777';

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
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();

    const tokenHash = hashSessionToken('amc-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-amc',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'service@revotek.in',
          fullName: 'Service Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'service_manager', name: 'Service Manager' }],
        permissions: ['amc.read', 'amc.create', 'amc.update'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('generates accurate monthly and quarterly AMC visit schedules', () => {
    const monthly = generateAmcVisitDates('2026-01-01', '2026-12-31', 'monthly');
    const quarterly = generateAmcVisitDates('2026-01-01', '2026-12-31', 'quarterly');
    expect(monthly).toHaveLength(12);
    expect(quarterly).toHaveLength(4);
  });

  it('rejects AMC contracts where endDate is not after startDate', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/amc/contracts')
      .set('Authorization', 'Bearer amc-token')
      .send({
        customerId: '44444444-4444-4444-8444-444444444444',
        siteId: '55555555-5555-4555-8555-555555555555',
        planType: 'comprehensive',
        billingFrequency: 'quarterly',
        visitFrequency: 'monthly',
        startDate: '2026-12-01',
        endDate: '2026-11-01',
        contractValue: 120000,
        elevatorIds: ['66666666-6666-4666-8666-666666666666'],
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');

    const sameDayRes = await request(app)
      .post('/api/v1/amc/contracts')
      .set('Authorization', 'Bearer amc-token')
      .send({
        customerId: '44444444-4444-4444-8444-444444444444',
        siteId: '55555555-5555-4555-8555-555555555555',
        planType: 'comprehensive',
        billingFrequency: 'quarterly',
        visitFrequency: 'monthly',
        startDate: '2026-12-01',
        endDate: '2026-12-01',
        contractValue: 120000,
        elevatorIds: ['66666666-6666-4666-8666-666666666666'],
      });
    expect(sameDayRes.status).toBe(400);
    expect(sameDayRes.body.error.message).toContain('after start date');
  });

  it('prevents renewing an already-renewed AMC contract', async () => {
    vi.spyOn(amcRepository, 'findContractById').mockResolvedValue({
      id: contractId,
      contractNumber: 'AMC-0001',
      customerId: '44444444-4444-4444-8444-444444444444',
      siteId: '55555555-5555-4555-8555-555555555555',
      planType: 'comprehensive',
      billingFrequency: 'quarterly',
      visitFrequency: 'monthly',
      startDate: '2025-01-01',
      endDate: '2025-12-31',
      contractValue: '120000.00',
      status: 'renewed',
      renewedFromContractId: null,
      notes: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/amc/contracts/${contractId}/renew`)
      .set('Authorization', 'Bearer amc-token')
      .send({
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        contractValue: 132000,
      });

    expect(res.status).toBe(409);
  });
});
