import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { notificationsRepository } from '../modules/notifications/notifications.repository.js';
import { reportsRepository } from '../modules/reports/reports.repository.js';

describe('Notifications & Reports API', () => {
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

    const stdHash = hashSessionToken('notif-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== stdHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-notif',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'ops@revotek.in',
          fullName: 'Ops Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: 'r1', code: 'service_manager', name: 'Service Manager' }],
        permissions: ['reports.read', 'amc.read', 'notifications.sync', 'notifications.read'],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('lists notifications with unread counts and syncs system reminders', async () => {
    vi.spyOn(notificationsRepository, 'listFeed').mockResolvedValue({
      unreadCount: 1,
      items: [
        {
          id: 'n1',
          category: 'amc',
          severity: 'warning',
          title: 'AMC Renewal Due: AMC-0001',
          message: 'Contract expires in 14 days.',
          actionPath: '/amc/expiring',
          isRead: false,
          readAt: null,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    vi.spyOn(notificationsRepository, 'syncSystemReminders').mockResolvedValue({ createdCount: 2 });

    const app = createApp();
    const feedRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', 'Bearer notif-token');
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.data.unreadCount).toBe(1);

    const syncRes = await request(app)
      .post('/api/v1/notifications/sync-reminders')
      .set('Authorization', 'Bearer notif-token');
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.createdCount).toBe(2);
  });

  it('generates domain reports and enforces export permissions for finance/payroll', async () => {
    vi.spyOn(reportsRepository, 'generate').mockResolvedValue({
      domain: 'amc',
      title: 'AMC Contracts Report',
      description: 'AMC portfolio summary',
      columns: [{ key: 'contractNumber', header: 'AMC #' }],
      rows: [{ contractNumber: 'AMC-0001' }],
      summary: [{ label: 'AMC Contracts', value: '1' }],
    });

    const app = createApp();
    const amcRes = await request(app)
      .get('/api/v1/reports/amc')
      .set('Authorization', 'Bearer notif-token');
    expect(amcRes.status).toBe(200);
    expect(amcRes.body.data.rows[0].contractNumber).toBe('AMC-0001');

    const pdfRes = await request(app)
      .get('/api/v1/reports/amc/pdf')
      .set('Authorization', 'Bearer notif-token');
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    // Service Manager lacks finance.export -> must be 403
    const finRes = await request(app)
      .get('/api/v1/reports/finance')
      .set('Authorization', 'Bearer notif-token');
    expect(finRes.status).toBe(403);
  });
});
