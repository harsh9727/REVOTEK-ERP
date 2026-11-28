import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { inventoryRepository } from '../modules/inventory/inventory.repository.js';
import { BadRequestError } from '../shared/errors/app-error.js';

describe('Inventory & Stock Ledger API', () => {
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

    const tokenHash = hashSessionToken('inv-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-inv',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'inv@revotek.in',
          fullName: 'Inventory Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'inventory_manager', name: 'Inventory Manager' }],
        permissions: ['inventory.read', 'inventory.write'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('rejects negative stock movements when insufficient stock is available', async () => {
    vi.spyOn(inventoryRepository, 'recordMovementTransaction').mockRejectedValue(
      new BadRequestError('Insufficient stock in Main Warehouse. Available: 2, requested: 10'),
    );

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/inventory/movements')
      .set('Authorization', 'Bearer inv-token')
      .send({
        movementType: 'stock_out',
        itemId: '44444444-4444-4444-8444-444444444444',
        warehouseId: '55555555-5555-4555-8555-555555555555',
        quantity: 10,
        reason: 'Issue to site',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Insufficient stock');
  });
});
