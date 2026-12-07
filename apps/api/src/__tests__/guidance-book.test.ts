import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUIDANCE_BOOK_CHAPTERS } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';

describe('Guidance Book API', () => {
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

  function mockValidSession(token: string) {
    const tokenHash = hashSessionToken(token);
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'user@revotek.in',
          fullName: 'ERP User',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'employee', name: 'Employee' }],
        permissions: ['hr.read'],
      };
    });
  }

  it('requires authentication and serves all ERP chapters with filtering', async () => {
    mockValidSession('guide-token');
    const app = createApp();

    const unauth = await request(app).get('/api/v1/guidance/chapters');
    expect(unauth.status).toBe(401);

    const allRes = await request(app)
      .get('/api/v1/guidance/chapters')
      .set('Authorization', 'Bearer guide-token');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.chapters.length).toBe(GUIDANCE_BOOK_CHAPTERS.length);

    const hrRes = await request(app)
      .get('/api/v1/guidance/chapters?moduleId=hr')
      .set('Authorization', 'Bearer guide-token');
    expect(hrRes.status).toBe(200);
    expect(hrRes.body.data.chapters).toHaveLength(1);
    expect(hrRes.body.data.chapters[0].id).toBe('hr');
    expect(hrRes.body.data.chapters[0].connections.length).toBeGreaterThanOrEqual(4);
  });

  it('generates downloadable PDF for both a single module chapter and the full book', async () => {
    mockValidSession('guide-pdf-token');
    const app = createApp();

    const hrPdfRes = await request(app)
      .get('/api/v1/guidance/download/pdf?moduleId=hr')
      .set('Authorization', 'Bearer guide-pdf-token')
      .buffer(true);

    expect(hrPdfRes.status).toBe(200);
    expect(hrPdfRes.headers['content-type']).toContain('application/pdf');
    expect(hrPdfRes.headers['content-disposition']).toContain('Revotek-ERP-Guide-HR.pdf');
    expect(Buffer.isBuffer(hrPdfRes.body)).toBe(true);
    expect(hrPdfRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const fullPdfRes = await request(app)
      .get('/api/v1/guidance/download/pdf?moduleId=all')
      .set('Authorization', 'Bearer guide-pdf-token')
      .buffer(true);

    expect(fullPdfRes.status).toBe(200);
    expect(fullPdfRes.headers['content-disposition']).toContain(
      'Revotek-ERP-Complete-Reference-Book.pdf',
    );
    expect(fullPdfRes.body.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const missingRes = await request(app)
      .get('/api/v1/guidance/download/pdf?moduleId=nonexistent')
      .set('Authorization', 'Bearer guide-pdf-token');
    expect(missingRes.status).toBe(404);
  });
});
