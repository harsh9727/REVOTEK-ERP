import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { crmRepository } from '../modules/crm/crm.repository.js';

describe('CRM & Lead Management API', () => {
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

    const salesHash = hashSessionToken('sales-crm-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== salesHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-sales',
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
        permissions: ['leads.read', 'leads.create', 'leads.update'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('prevents duplicate open leads with matching phone and site', async () => {
    vi.spyOn(crmRepository, 'findDuplicateOpenLead').mockResolvedValue({
      id: leadId,
      leadNumber: 'LEAD-0001',
      contactName: 'Existing Contact',
      companyName: null,
      email: null,
      phone: '9876543210',
      city: null,
      buildingName: 'Skyline Tower',
      requirementType: 'new_installation',
      elevatorCount: 2,
      estimatedValue: '1500000',
      sourceId: null,
      assignedEmployeeId: null,
      stage: 'contacted',
      lostReason: null,
      nextFollowUpDate: null,
      convertedCustomerId: null,
      convertedAt: null,
      notes: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/crm/leads')
      .set('Authorization', 'Bearer sales-crm-token')
      .send({
        contactName: 'New Contact',
        phone: '9876543210',
        buildingName: 'Skyline Tower',
        requirementType: 'new_installation',
        elevatorCount: 2,
        estimatedValue: 1500000,
        stage: 'new',
      });

    expect(res.status).toBe(409);
  });

  it('requires a lostReason when marking a lead as lost', async () => {
    vi.spyOn(crmRepository, 'findLeadById').mockResolvedValue({
      id: leadId,
      leadNumber: 'LEAD-0001',
      contactName: 'Contact',
      companyName: null,
      email: null,
      phone: '9876543210',
      city: null,
      buildingName: 'Skyline Tower',
      requirementType: 'amc',
      elevatorCount: 1,
      estimatedValue: '50000',
      sourceId: null,
      assignedEmployeeId: null,
      stage: 'proposal_sent',
      lostReason: null,
      nextFollowUpDate: null,
      convertedCustomerId: null,
      convertedAt: null,
      notes: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/crm/leads/${leadId}/stage`)
      .set('Authorization', 'Bearer sales-crm-token')
      .send({ stage: 'lost', lostReason: '' });

    expect(res.status).toBe(400);
  });
});
