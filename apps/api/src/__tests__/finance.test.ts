import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { financeRepository } from '../modules/finance/finance.repository.js';
import { BadRequestError } from '../shared/errors/app-error.js';

describe('Finance Management API', () => {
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

    const readHash = hashSessionToken('fin-read-token');
    const writeHash = hashSessionToken('fin-write-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== readHash && hash !== writeHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-fin',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'acc@revotek.in',
          fullName: 'Chief Accountant',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: 'r-acc', code: 'accountant', name: 'Accountant' }],
        permissions:
          hash === writeHash
            ? ['finance.read', 'expenses.read', 'expenses.approve', 'payments.read']
            : ['finance.read', 'expenses.read', 'payments.read'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('rejects overpayments against customer invoices and requires expenses.approve to write', async () => {
    const app = createApp();

    const denyRes = await request(app)
      .post('/api/v1/finance/customer-payments')
      .set('Authorization', 'Bearer fin-read-token')
      .send({});
    expect(denyRes.status).toBe(403);

    vi.spyOn(financeRepository, 'recordCustomerPayment').mockRejectedValue(
      new BadRequestError('Payment amount (60000) exceeds remaining balance (50000.00)'),
    );

    const overpayRes = await request(app)
      .post('/api/v1/finance/customer-payments')
      .set('Authorization', 'Bearer fin-write-token')
      .send({
        invoiceDocumentId: '44444444-4444-4444-8444-444444444444',
        paymentDate: '2026-11-28',
        amount: 60000,
        paymentMode: 'bank_transfer',
      });
    expect(overpayRes.status).toBe(400);
  });

  it('lists outstanding customer receivables and supplier payables', async () => {
    vi.spyOn(financeRepository, 'listOutstanding').mockResolvedValue([
      {
        id: 'doc-1',
        kind: 'receivable',
        documentNumber: 'INV-0001',
        partyName: 'Horizon Towers Pvt Ltd',
        dueDate: '2026-12-10',
        totalAmount: '118000.00',
        paidAmount: '50000.00',
        balanceDue: 68000,
        status: 'partially_paid',
      },
    ]);

    const app = createApp();
    const res = await request(app)
      .get('/api/v1/finance/outstanding')
      .set('Authorization', 'Bearer fin-read-token');

    expect(res.status).toBe(200);
    expect(res.body.data[0].balanceDue).toBe(68000);
  });
});
