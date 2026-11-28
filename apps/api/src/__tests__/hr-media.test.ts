import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { hrRepository } from '../modules/hr/hr.repository.js';

describe('HR Management & Cloudinary Media API', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      LOG_LEVEL: 'silent',
      CLOUDINARY_CLOUD_NAME: 'revotek-test',
      CLOUDINARY_API_KEY: 'test-key-123',
      CLOUDINARY_API_SECRET: 'test-secret-xyz',
      CLOUDINARY_UPLOAD_FOLDER: 'revotek-erp-test',
    };
    resetEnvCache();
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();

    const tokenHash = hashSessionToken('hr-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-hr',
        user: {
          id: '22222222-2222-4222-8222-222222222222',
          email: 'hr@revotek.in',
          fullName: 'HR Manager',
          phone: null,
          status: 'active',
          mustChangePassword: false,
          lastLoginAt: null,
        },
        roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'hr_manager', name: 'HR Manager' }],
        permissions: [
          'departments.read',
          'departments.create',
          'departments.delete',
          'employees.read',
          'employees.create',
          'media.upload',
        ],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('prevents archiving a department that still has assigned employees', async () => {
    const deptId = '44444444-4444-4444-8444-444444444444';
    vi.spyOn(hrRepository, 'findDepartmentById').mockResolvedValue({
      id: deptId,
      code: 'SVC',
      name: 'Service Operations',
      description: null,
      isActive: true,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });
    vi.spyOn(hrRepository, 'countEmployeesInDepartment').mockResolvedValue(3);

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/hr/departments/${deptId}/archive`)
      .set('Authorization', 'Bearer hr-token');

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('3 assigned employee');
  });

  it('prevents duplicate employee email on creation', async () => {
    vi.spyOn(hrRepository, 'employeeEmailExists').mockResolvedValue(true);

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/hr/employees')
      .set('Authorization', 'Bearer hr-token')
      .send({
        fullName: 'Amit Sharma',
        email: 'amit@revotek.in',
        phone: '9876543210',
        departmentId: '44444444-4444-4444-8444-444444444444',
        designationId: '55555555-5555-4555-8555-555555555555',
        employmentType: 'full_time',
        status: 'active',
        joiningDate: '2026-11-01',
      });

    expect(res.status).toBe(409);
  });

  it('generates signed Cloudinary parameters and rejects disallowed file types', async () => {
    const app = createApp();

    const validRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', 'Bearer hr-token')
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee',
        relatedEntityId: 'EMP-0001',
        filename: 'aadhaar.pdf',
        mimeType: 'application/pdf',
        bytes: 120_000,
      });

    expect(validRes.status).toBe(200);
    expect(validRes.body.data.cloudName).toBe('revotek-test');
    expect(validRes.body.data.deliveryType).toBe('authenticated');
    expect(validRes.body.data.signature).toBeTruthy();

    const badMimeRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', 'Bearer hr-token')
      .send({
        category: 'employee_profile',
        relatedEntityType: 'employee',
        relatedEntityId: 'EMP-0001',
        filename: 'payload.exe',
        mimeType: 'application/x-msdownload',
        bytes: 50_000,
      });

    expect(badMimeRes.status).toBe(400);
  });
});
