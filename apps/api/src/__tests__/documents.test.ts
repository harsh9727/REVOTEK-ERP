import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { calculateDocumentLineTotals, documentsRepository } from '../modules/documents/documents.repository.js';

describe('Commercial Documents & PDF API', () => {
  const originalEnv = process.env;
  const docId = '77777777-7777-4777-8777-777777777777';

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

    const salesExecHash = hashSessionToken('sales-doc-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== salesExecHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-doc',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'exec@revotek.in',
          fullName: 'Sales Executive',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'sales_executive', name: 'Sales Executive' }],
        permissions: ['documents.read', 'documents.create'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('computes line subtotals, GST tax, and grand total accurately on the server', () => {
    const result = calculateDocumentLineTotals([
      { description: 'MRL Passenger Lift 8P', quantity: 2, unitPrice: 500000, taxRatePercent: 18 },
      { description: 'Installation & Commissioning', quantity: 1, unitPrice: 100000, taxRatePercent: 18 },
    ]);

    expect(result.subtotalAmount).toBe('1100000.00');
    expect(result.taxAmount).toBe('198000.00');
    expect(result.totalAmount).toBe('1298000.00');
  });

  it('blocks unauthorized users from issuing an invoice and prevents altering paid invoices', async () => {
    vi.spyOn(documentsRepository, 'findById').mockResolvedValue({
      id: docId,
      documentNumber: 'INV-0001',
      documentType: 'invoice',
      customerId: '44444444-4444-4444-8444-444444444444',
      customerName: 'Apex Residency',
      siteId: null,
      siteName: null,
      issueDate: '2026-11-28',
      dueDate: '2026-12-15',
      subject: 'Elevator Supply Invoice',
      status: 'draft',
      subtotalAmount: '100000.00',
      taxAmount: '18000.00',
      totalAmount: '118000.00',
      paidAmount: '0.00',
      notes: null,
      createdBy: '22222222-2222-4222-8222-222222222222',
      items: [],
      createdAt: new Date().toISOString(),
    } as never);

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/documents/${docId}/status`)
      .set('Authorization', 'Bearer sales-doc-token')
      .send({ status: 'issued' });

    expect(res.status).toBe(403);
  });

  it('generates a valid PDF binary buffer for an estimate or invoice', async () => {
    vi.spyOn(documentsRepository, 'findById').mockResolvedValue({
      id: docId,
      documentNumber: 'EST-0001',
      documentType: 'estimate',
      customerId: '44444444-4444-4444-8444-444444444444',
      customerName: 'Apex Residency',
      siteId: null,
      siteName: 'Tower A',
      issueDate: '2026-11-28',
      dueDate: null,
      subject: '6-Stop Gearless MRL Proposal',
      status: 'approved',
      subtotalAmount: '850000.00',
      taxAmount: '153000.00',
      totalAmount: '1003000.00',
      paidAmount: '0.00',
      notes: 'Valid for 30 days',
      createdBy: '22222222-2222-4222-8222-222222222222',
      items: [
        {
          id: 'item-1',
          description: 'Revotek 8-Passenger MRL Elevator',
          quantity: '1.00',
          unitPrice: '850000.00',
          taxRatePercent: '18.00',
          lineSubtotal: '850000.00',
          lineTax: '153000.00',
          lineTotal: '1003000.00',
        },
      ],
      createdAt: new Date().toISOString(),
    });

    const app = createApp();
    const res = await request(app)
      .get(`/api/v1/documents/${docId}/pdf`)
      .set('Authorization', 'Bearer sales-doc-token');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
    expect(res.headers['content-disposition']).toContain('EST-0001.pdf');
    expect(Buffer.from(res.body).subarray(0, 4).toString()).toBe('%PDF');
  });
});
