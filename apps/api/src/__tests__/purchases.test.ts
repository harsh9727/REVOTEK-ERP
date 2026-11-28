import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { purchasesRepository } from '../modules/purchases/purchases.repository.js';

describe('Purchase Management API', () => {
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
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();

    const readHash = hashSessionToken('pur-read-token');
    const writeHash = hashSessionToken('pur-write-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== readHash && hash !== writeHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-pur',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'pur@revotek.in',
          fullName: 'Purchase Officer',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'inventory_manager', name: 'Inventory Manager' }],
        permissions:
          hash === writeHash
            ? ['suppliers.read', 'purchases.read', 'purchases.approve']
            : ['suppliers.read', 'purchases.read'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('requires purchases.read and enforces purchases.approve on write actions', async () => {
    const app = createApp();
    vi.spyOn(purchasesRepository, 'listPurchaseOrders').mockResolvedValue({
      totalItems: 0,
      items: [],
    });

    const listRes = await request(app)
      .get('/api/v1/purchases/orders')
      .set('Authorization', 'Bearer pur-read-token');
    expect(listRes.status).toBe(200);

    const denyRes = await request(app)
      .post('/api/v1/purchases/orders')
      .set('Authorization', 'Bearer pur-read-token')
      .send({});
    expect(denyRes.status).toBe(403);
  });

  it('records goods receipt when inventory manager approves and receives stock', async () => {
    const app = createApp();
    vi.spyOn(purchasesRepository, 'createGoodsReceipt').mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      grnNumber: 'GRN-0001',
      purchaseOrderId: '11111111-1111-4111-8111-111111111111',
      warehouseId: '22222222-2222-4222-8222-222222222222',
      receivedDate: '2026-11-28',
      challanNumber: 'CH-102',
      notes: null,
      receivedBy: '22222222-2222-4222-8222-222222222222',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await request(app)
      .post('/api/v1/purchases/receipts')
      .set('Authorization', 'Bearer pur-write-token')
      .send({
        purchaseOrderId: '11111111-1111-4111-8111-111111111111',
        warehouseId: '22222222-2222-4222-8222-222222222222',
        receivedDate: '2026-11-28',
        challanNumber: 'CH-102',
        items: [
          {
            purchaseOrderItemId: '44444444-4444-4444-8444-444444444444',
            receivedQuantity: 4,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.grnNumber).toBe('GRN-0001');
  });
});
