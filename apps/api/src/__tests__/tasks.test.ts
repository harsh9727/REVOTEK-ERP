import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { tasksRepository } from '../modules/tasks/tasks.repository.js';

describe('Tasks API', () => {
  const originalEnv = process.env;
  const taskId = '77777777-7777-4777-8777-777777777777';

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

    const techHash = hashSessionToken('tech-task-token');
    const mgrHash = hashSessionToken('mgr-task-token');

    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === techHash) {
        return {
          sessionId: '11111111-1111-4111-8111-111111111111',
          csrfToken: 'csrf-tech',
          user: {
            id: '22222222-2222-4222-8222-222222222222',
            email: 'tech@revotek.in',
            fullName: 'Technician',
            phone: null,
            status: 'active',
            mustChangePassword: false,
            lastLoginAt: null,
          },
          roles: [{ id: '33333333-3333-4333-8333-333333333333', code: 'technician', name: 'Technician' }],
          permissions: ['tasks.read', 'tasks.update'],
        };
      }
      if (hash === mgrHash) {
        return {
          sessionId: '44444444-4444-4444-8444-444444444444',
          csrfToken: 'csrf-mgr',
          user: {
            id: '55555555-5555-4555-8555-555555555555',
            email: 'service@revotek.in',
            fullName: 'Service Manager',
            phone: null,
            status: 'active',
            mustChangePassword: false,
            lastLoginAt: null,
          },
          roles: [{ id: '66666666-6666-4666-8666-666666666666', code: 'service_manager', name: 'Service Manager' }],
          permissions: ['tasks.read', 'tasks.create', 'tasks.update', 'tasks.assign'],
        };
      }
      return null;
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('forbids technicians without tasks.assign from assigning tasks', async () => {
    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/tasks/${taskId}/assign`)
      .set('Authorization', 'Bearer tech-task-token')
      .send({ assigneeIds: ['88888888-8888-4888-8888-888888888888'] });

    expect(res.status).toBe(403);
  });

  it('rejects invalid task status transitions such as verified -> pending', async () => {
    vi.spyOn(tasksRepository, 'findDetailById').mockResolvedValue({
      id: taskId,
      taskNumber: 'TASK-0001',
      title: 'Quarterly AMC Inspection',
      description: null,
      taskType: 'amc_service',
      priority: 'high',
      status: 'verified',
      dueDate: '2026-11-30',
      isOverdue: false,
      completedAt: new Date().toISOString(),
      siteName: 'Skyline Heights',
      estimatedMinutes: 90,
      assignees: [],
      createdAt: new Date().toISOString(),
      history: [],
      comments: [],
      attachments: [],
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/tasks/${taskId}/status`)
      .set('Authorization', 'Bearer mgr-task-token')
      .send({ status: 'pending' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Invalid status transition');
  });
});
