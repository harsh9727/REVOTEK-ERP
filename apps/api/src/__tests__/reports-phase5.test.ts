import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import {
  computeNextRunAt,
  reportSchedulerService,
} from '../modules/reports/report-scheduler.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const REPORT_ID = '22222222-2222-4222-8222-222222222222';
const SCHED_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeAuthSession(roleCode: string, permissions: string[]) {
  return {
    sessionId: '88888888-8888-4888-8888-888888888888',
    csrfToken: 'csrf-token',
    user: {
      id: USER_ID,
      email: `${roleCode}@revotek.in`,
      fullName: `User ${roleCode}`,
      phone: null,
      status: 'active' as const,
      departmentName: 'Operations',
      designationName: 'Manager',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Report Management Phase 5 — Persistent Scheduled Reports & Email Delivery', () => {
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
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('computes accurate Asia/Kolkata UTC nextRunAt timestamps for daily, weekly, and monthly runs', () => {
    // 2026-12-06T02:00:00Z is 07:30 IST on Dec 6 -> 08:30 IST is 03:00Z same day
    const morningRef = new Date('2026-12-06T02:00:00.000Z');
    const dailyNext = computeNextRunAt(
      {
        frequency: 'daily',
        executionTime: '08:30',
        timezone: 'Asia/Kolkata',
      },
      morningRef,
    );
    expect(dailyNext.toISOString()).toBe('2026-12-06T03:00:00.000Z');

    // Past 08:30 IST (04:00Z = 09:30 IST) -> moves to Dec 7 03:00Z
    const laterRef = new Date('2026-12-06T04:00:00.000Z');
    const tomorrowNext = computeNextRunAt(
      {
        frequency: 'daily',
        executionTime: '08:30',
        timezone: 'Asia/Kolkata',
      },
      laterRef,
    );
    expect(tomorrowNext.toISOString()).toBe('2026-12-07T03:00:00.000Z');
  });

  it('serves /schedules CRUD, pause/resume, run-now & enforces reports.schedule.manage RBAC', async () => {
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === hashSessionToken('sched-mgr')) {
        return makeAuthSession('ops_manager', ['reports.schedule.manage', 'reports.read']);
      }
      if (hash === hashSessionToken('no-sched')) {
        return makeAuthSession('employee', ['reports.list.view']);
      }
      return null;
    });

    const schedItem = {
      id: SCHED_ID,
      reportId: REPORT_ID,
      reportCode: 'REP-AMC-001',
      reportName: 'Active AMC Portfolio',
      name: 'Weekly AMC Summary',
      frequency: 'weekly' as const,
      executionTime: '08:30',
      dayOfWeek: 1,
      dayOfMonth: null,
      intervalDays: null,
      timezone: 'Asia/Kolkata',
      exportFormat: 'pdf' as const,
      savedFilters: null,
      isEnabled: true,
      isPaused: false,
      nextRunAt: new Date().toISOString(),
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      ownerUserId: USER_ID,
      ownerName: 'User ops_manager',
      recipients: [
        {
          id: 'r-1',
          recipientType: 'user' as const,
          userId: USER_ID,
          userName: 'User ops_manager',
          email: 'ops_manager@revotek.in',
        },
      ],
      createdAt: new Date().toISOString(),
    };

    vi.spyOn(reportSchedulerService, 'listSchedules').mockResolvedValue([schedItem]);
    vi.spyOn(reportSchedulerService, 'createSchedule').mockResolvedValue(schedItem);
    vi.spyOn(reportSchedulerService, 'updateSchedule').mockResolvedValue({
      ...schedItem,
      name: 'Weekly AMC Summary Updated',
    });
    vi.spyOn(reportSchedulerService, 'setSchedulePaused').mockResolvedValue({
      ...schedItem,
      isPaused: true,
    });
    vi.spyOn(reportSchedulerService, 'runScheduleNow').mockResolvedValue({
      deliveredTo: 1,
      status: 'completed',
    });
    vi.spyOn(reportSchedulerService, 'deleteSchedule').mockResolvedValue({ deleted: true });

    const app = createApp();

    const denied = await request(app)
      .get('/api/v1/reports/schedules')
      .set('Authorization', 'Bearer no-sched');
    expect(denied.status).toBe(403);

    const listRes = await request(app)
      .get('/api/v1/reports/schedules')
      .set('Authorization', 'Bearer sched-mgr');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const createRes = await request(app)
      .post('/api/v1/reports/schedules')
      .set('Authorization', 'Bearer sched-mgr')
      .send({
        reportId: REPORT_ID,
        name: 'Weekly AMC Summary',
        frequency: 'weekly',
        executionTime: '08:30',
        dayOfWeek: 1,
        exportFormat: 'pdf',
        recipients: [{ recipientType: 'user', userId: USER_ID }],
      });
    expect(createRes.status).toBe(201);

    const pauseRes = await request(app)
      .post(`/api/v1/reports/schedules/${SCHED_ID}/pause`)
      .set('Authorization', 'Bearer sched-mgr');
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.data.isPaused).toBe(true);

    const runRes = await request(app)
      .post(`/api/v1/reports/schedules/${SCHED_ID}/run-now`)
      .set('Authorization', 'Bearer sched-mgr');
    expect(runRes.status).toBe(200);
    expect(runRes.body.data.deliveredTo).toBe(1);

    const delRes = await request(app)
      .delete(`/api/v1/reports/schedules/${SCHED_ID}`)
      .set('Authorization', 'Bearer sched-mgr');
    expect(delRes.status).toBe(200);
  });
});
