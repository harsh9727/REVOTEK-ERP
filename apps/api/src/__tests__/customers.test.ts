import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { customersRepository } from '../modules/customers/customers.repository.js';

describe('Customers, Sites & Elevators API', () => {
  const originalEnv = process.env;
  const leadId = '77777777-7777-4777-8777-777777777777';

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

    const tokenHash = hashSessionToken('cust-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-cust',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'sales@revotek.in',
          fullName: 'Sales Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'sales_manager', name: 'Sales Manager' }],
        permissions: ['customers.read', 'customers.create', 'sites.read', 'sites.create', 'elevators.read'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('prevents duplicate customer creation on matching primary phone', async () => {
    vi.spyOn(customersRepository, 'findCustomerByPhone').mockResolvedValue({
      id: '44444444-4444-4444-8444-444444444444',
      customerCode: 'CUST-0001',
      companyName: 'Apex Residency',
      customerType: 'society',
      gstin: null,
      primaryPhone: '9876543210',
      email: null,
      billingAddress: null,
      city: 'Pune',
      state: 'MH',
      sourceLeadId: null,
      isActive: true,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', 'Bearer cust-token')
      .send({
        companyName: 'Duplicate Society',
        customerType: 'society',
        primaryPhone: '9876543210',
        isActive: true,
      });

    expect(res.status).toBe(409);
  });

  it('prevents duplicate customer creation when converting an already-converted lead', async () => {
    vi.spyOn(customersRepository, 'convertLeadToCustomerTransaction').mockResolvedValue({
      status: 'already_converted',
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/customers/convert-lead/${leadId}`)
      .set('Authorization', 'Bearer cust-token');

    expect(res.status).toBe(409);
  });
});
