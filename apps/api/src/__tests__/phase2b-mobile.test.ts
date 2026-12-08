import express from 'express';
import request from 'supertest';
import { MAX_IMAGE_UPLOAD_BYTES } from '@revotek/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as dbModule from '../db/index.js';
import { openApiSpec } from '../docs/openapi.js';
import { errorHandler } from '../middleware/error-handler.js';
import { withMobileIdempotency } from '../middleware/idempotency.js';
import { adminSecurityService, DEFAULT_SECURITY_POLICY } from '../modules/admin/admin-security.service.js';
import { amcRepository } from '../modules/amc/amc.repository.js';
import { attendanceRepository } from '../modules/attendance/attendance.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import type { AuthContext } from '../modules/auth/auth.context.js';
import { setAuthContext } from '../modules/auth/auth.context.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { hashPassword, hashSessionToken } from '../modules/auth/password.js';
import { customersRepository } from '../modules/customers/customers.repository.js';
import * as customersScope from '../modules/customers/customers.scope.js';
import { dashboardRepository } from '../modules/dashboard/dashboard.repository.js';
import { financeRepository } from '../modules/finance/finance.repository.js';
import { hrRepository } from '../modules/hr/hr.repository.js';
import { hrScopeRepository } from '../modules/hr/hr.scope.js';
import { hrService } from '../modules/hr/hr.service.js';
import {
  haversineDistanceMeters,
  validateCapturedAtBounds,
} from '../modules/mobile/location.service.js';
import * as locationService from '../modules/mobile/location.service.js';
import { dispatchPushRelayChannel } from '../modules/notifications/notification-providers.js';
import { notificationsRepository } from '../modules/notifications/notifications.repository.js';
import { payrollRepository } from '../modules/payroll/payroll.repository.js';
import { tasksRepository } from '../modules/tasks/tasks.repository.js';
import * as tasksScope from '../modules/tasks/tasks.scope.js';

const TOKENS = {
  emp: 'p2b-emp-token',
  techAssigned: 'p2b-tech-assigned-token',
  techOther: 'p2b-tech-other-token',
} as const;

const IDS = {
  empUser: '11000000-0000-4000-8000-000000000001',
  techUser: '11000000-0000-4000-8000-000000000002',
  otherTechUser: '11000000-0000-4000-8000-000000000003',
  empId: '22000000-0000-4000-8000-000000000001',
  techEmpId: '22000000-0000-4000-8000-000000000002',
  otherTechEmpId: '22000000-0000-4000-8000-000000000003',
  attId: '33000000-0000-4000-8000-000000000001',
  taskId: '44000000-0000-4000-8000-000000000001',
  commentId: '44000000-0000-4000-8000-000000000002',
  customerId: '55000000-0000-4000-8000-000000000001',
  siteId: '55000000-0000-4000-8000-000000000002',
  elevatorId: '55000000-0000-4000-8000-000000000003',
  visitId: '66000000-0000-4000-8000-000000000001',
  contractId: '66000000-0000-4000-8000-000000000002',
  sessionId1: '77000000-0000-4000-8000-000000000001',
} as const;

function makeAuthContext(
  userId: string,
  roleCode: string,
  permissions: string[],
): Omit<AuthContext, 'authScheme'> {
  return {
    sessionId: IDS.sessionId1,
    csrfToken: `csrf-${userId}`,
    user: {
      id: userId,
      email: `${roleCode}@revotek.in`,
      fullName: `User ${roleCode}`,
      phone: '9876543210',
      status: 'active',
      mustChangePassword: false,
      lastLoginAt: null,
    },
    roles: [{ id: `role-${roleCode}`, code: roleCode, name: roleCode }],
    permissions,
  };
}

describe('Phase 2B — Mobile Foundations, Auth Rotation, Self-Service & Field APIs', () => {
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

    const sessionMap = new Map<string, Omit<AuthContext, 'authScheme'>>([
      [
        hashSessionToken(TOKENS.emp),
        makeAuthContext(IDS.empUser, 'employee', ['attendance.read', 'attendance.create', 'leave.read']),
      ],
      [
        hashSessionToken(TOKENS.techAssigned),
        makeAuthContext(IDS.techUser, 'technician', ['tasks.read', 'tasks.update', 'amc.read']),
      ],
      [
        hashSessionToken(TOKENS.techOther),
        makeAuthContext(IDS.otherTechUser, 'technician', ['tasks.read', 'tasks.update', 'amc.read']),
      ],
    ]);

    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      return sessionMap.get(hash) ?? null;
    });

    vi.spyOn(hrScopeRepository, 'findUserEmployeeScope').mockImplementation(async (userId) => {
      const empId =
        userId === IDS.empUser
          ? IDS.empId
          : userId === IDS.techUser
            ? IDS.techEmpId
            : IDS.otherTechEmpId;
      return {
        ownEmployeeId: empId,
        managedDepartmentIds: [],
        teamEmployeeIds: [],
      };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.env = originalEnv;
    resetEnvCache();
  });

  it('supports web cookie login without refresh payload and mobile Bearer login with rotating refresh tokens + reuse detection', async () => {
    const app = createApp();
    const passwordHash = await hashPassword('Secret@1234');

    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue(DEFAULT_SECURITY_POLICY);
    const loginUser = {
      id: IDS.empUser,
      email: 'emp@revotek.in',
      passwordHash,
      fullName: 'Field Employee',
      phone: '9876543210',
      status: 'active' as const,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
    };
    vi.spyOn(authRepository, 'findUserByEmail').mockResolvedValue(loginUser);
    vi.spyOn(authRepository, 'findUserByLoginIdentifier').mockResolvedValue(loginUser);
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();
    vi.spyOn(authRepository, 'findEmployeeSummaryByUserId').mockResolvedValue({
      employeeId: IDS.empId,
      employeeCode: 'EMP-0101',
      fullName: 'Field Employee',
      departmentName: 'Service',
      designationName: 'Technician',
    });
    vi.spyOn(authRepository, 'getUserRolesAndPermissions').mockResolvedValue({
      roles: [{ id: 'r1', code: 'employee', name: 'Employee' }],
      permissions: ['tasks.read'],
    });
    vi.spyOn(authRepository, 'createSession').mockResolvedValue({
      id: IDS.sessionId1,
      expiresAt: new Date(Date.now() + 7_200_000),
      refreshExpiresAt: new Date(Date.now() + 30 * 86_400_000),
    });
    vi.spyOn(authRepository, 'recordLoginSuccess').mockResolvedValue();

    // 1. Standard Web Login preserves cookie auth and does NOT return mobile session block
    const webRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'emp@revotek.in', password: 'Secret@1234' });
    expect(webRes.status).toBe(200);
    expect(webRes.body.data.session).toBeUndefined();
    expect(webRes.headers['set-cookie']).toBeDefined();

    // 2. Mobile Login via employeeCode identifier returns accessToken + refreshToken + employee summary
    const mobileRes = await request(app)
      .post('/api/v1/auth/login')
      .send({
        identifier: 'EMP-0101',
        password: 'Secret@1234',
        clientType: 'mobile_android',
        deviceId: 'android-pixel-8',
        deviceLabel: 'Pixel 8 Work',
      });
    expect(mobileRes.status).toBe(200);
    expect(mobileRes.body.data.session.accessToken).toBeTypeOf('string');
    expect(mobileRes.body.data.session.refreshToken).toBeTypeOf('string');
    expect(mobileRes.body.data.employee.employeeCode).toBe('EMP-0101');

    // 3. Refresh token rotation & session-family reuse attack detection (HIGH-02)
    const refreshUser = {
      id: IDS.empUser,
      email: 'emp@revotek.in',
      fullName: 'Field Employee',
      phone: '9876543210',
      status: 'active' as const,
      mustChangePassword: false,
      passwordChangedAt: null,
      lastLoginAt: null,
    };
    const initialRefreshHash = hashSessionToken(mobileRes.body.data.session.refreshToken);
    const nextRefresh = vi
      .spyOn(authRepository, 'findSessionByRefreshTokenHash')
      .mockResolvedValueOnce({
        refreshTokenRecord: {
          id: 'rt-row-1',
          sessionId: IDS.sessionId1,
          userId: IDS.empUser,
          tokenHash: initialRefreshHash,
          expiresAt: new Date(Date.now() + 86_400_000),
          consumedAt: null,
          revokedAt: null,
          replacedById: null,
          createdAt: new Date(),
        },
        session: {
          id: IDS.sessionId1,
          userId: IDS.empUser,
          csrfToken: 'csrf-1',
          deviceType: 'mobile_android',
          deviceId: 'android-pixel-8',
          deviceLabel: 'Pixel 8 Work',
          refreshTokenHash: initialRefreshHash,
          expiresAt: new Date(Date.now() + 3_600_000),
          refreshExpiresAt: new Date(Date.now() + 86_400_000),
          createdAt: new Date(Date.now() - 60_000),
          revokedAt: null,
          revokeReason: null,
        } as never,
        user: refreshUser as never,
      })
      .mockResolvedValueOnce({
        refreshTokenRecord: {
          id: 'rt-row-1',
          sessionId: IDS.sessionId1,
          userId: IDS.empUser,
          tokenHash: initialRefreshHash,
          expiresAt: new Date(Date.now() + 86_400_000),
          consumedAt: new Date(), // already rotated -> reuse detection!
          revokedAt: null,
          replacedById: 'rt-row-2',
          createdAt: new Date(),
        },
        session: {
          id: IDS.sessionId1,
          userId: IDS.empUser,
          csrfToken: 'csrf-1',
          deviceType: 'mobile_android',
          deviceId: 'android-pixel-8',
          deviceLabel: 'Pixel 8 Work',
          refreshTokenHash: 'newer-rotated-hash',
          expiresAt: new Date(Date.now() + 3_600_000),
          refreshExpiresAt: new Date(Date.now() + 86_400_000),
          createdAt: new Date(Date.now() - 60_000),
          revokedAt: null,
          revokeReason: null,
        } as never,
        user: refreshUser as never,
      });

    vi.spyOn(authRepository, 'rotateMobileSessionToken').mockResolvedValue({
      status: 'rotated',
      sessionId: IDS.sessionId1,
    });
    const revokeFamilySpy = vi.spyOn(authRepository, 'revokeSessionFamily').mockResolvedValue();
    const revokeAllSpy = vi.spyOn(authRepository, 'revokeAllUserSessions').mockResolvedValue();

    const rotatedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: mobileRes.body.data.session.refreshToken });
    expect(rotatedRes.status).toBe(200);
    expect(rotatedRes.body.data.session.accessToken).not.toBe(
      mobileRes.body.data.session.accessToken,
    );
    expect(rotatedRes.body.data.session.refreshToken).not.toBe(
      mobileRes.body.data.session.refreshToken,
    );

    const reusedRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: mobileRes.body.data.session.refreshToken });
    expect(reusedRes.status).toBe(401);
    expect(revokeFamilySpy).toHaveBeenCalledWith(IDS.sessionId1, 'refresh_token_reuse_detected');
    expect(revokeAllSpy).not.toHaveBeenCalled();
    expect(nextRefresh).toHaveBeenCalledTimes(2);
  });

  it('serves /dashboard/my, allowlisted PATCH /hr/me, /finance/expenses/my, and /payroll/my-* self-service APIs', async () => {
    const app = createApp();

    vi.spyOn(dashboardRepository, 'getMobileHomeSummary').mockResolvedValue({
      employee: {
        id: IDS.empId,
        employeeCode: 'EMP-0101',
        fullName: 'Field Employee',
        email: 'emp@revotek.in',
        phone: '9876543210',
        status: 'active',
        departmentName: 'Service',
        designationName: 'Technician',
        profileMediaId: null,
      },
      attendanceToday: {
        attendanceDate: '2026-12-08',
        hasRecord: false,
        recordId: null,
        status: null,
        checkInAt: null,
        checkOutAt: null,
        workMinutes: 0,
        isFieldVisit: false,
        canCheckIn: true,
        canCheckOut: false,
      },
      tasksSummary: {
        openCount: 2,
        inProgressCount: 1,
        overdueCount: 0,
        dueTodayCount: 1,
        completedThisMonthCount: 4,
        upcomingTasks: [],
      },
      amcSummary: {
        upcomingVisitsCount: 1,
        overdueVisitsCount: 0,
        upcomingVisits: [],
      },
    });
    vi.spyOn(notificationsRepository, 'getUnreadCount').mockResolvedValue({
      unreadCount: 3,
      criticalUnreadCount: 0,
    });

    const dashRes = await request(app)
      .get('/api/v1/dashboard/my')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.tasksSummary.openCount).toBe(2);
    expect(dashRes.body.data.notifications.unreadCount).toBe(3);

    // Block disallowed privileged fields on PATCH /hr/me
    const badPatchRes = await request(app)
      .patch('/api/v1/hr/me')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ departmentId: IDS.customerId, status: 'terminated' });
    expect(badPatchRes.status).toBe(422);

    // Allow safe self-service fields on PATCH /hr/me
    vi.spyOn(hrRepository, 'findEmployeeByUserId').mockResolvedValue({
      id: IDS.empId,
      employeeCode: 'EMP-0101',
      userId: IDS.empUser,
      fullName: 'Field Employee',
      phone: '9876543210',
      personalEmail: 'old@example.com',
      address: 'Old Address',
      emergencyContactName: 'Mom',
      emergencyContactPhone: '9000000000',
      profileMediaId: null,
    } as never);
    const updateSelfSpy = vi.spyOn(hrRepository, 'updateMyEmployeeProfile').mockResolvedValue({} as never);
    vi.spyOn(hrRepository, 'getEmployeeProfileBundle').mockResolvedValue({} as never);

    const goodPatchRes = await request(app)
      .patch('/api/v1/hr/me')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ phone: '9988776655', city: 'Ahmedabad' });
    expect(goodPatchRes.status).toBe(200);
    expect(updateSelfSpy).toHaveBeenCalledWith(IDS.empId, { phone: '9988776655', city: 'Ahmedabad' }, IDS.empUser);

    // Finance /expenses/my strictly omits managedDepartmentIds and fullAccess
    const expSpy = vi
      .spyOn(financeRepository, 'listExpensesPaginated')
      .mockResolvedValue({ items: [], totalItems: 0 });
    const expRes = await request(app)
      .get('/api/v1/finance/expenses/my')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(expRes.status).toBe(200);
    expect(expSpy).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({
        userId: IDS.empUser,
        fullAccess: false,
        ownEmployeeId: IDS.empId,
        managedDepartmentIds: [],
      }),
    );

    // Payroll /my-* strictly passes ownEmployeeId
    const structSpy = vi.spyOn(payrollRepository, 'listSalaryStructures').mockResolvedValue([]);
    const advSpy = vi.spyOn(payrollRepository, 'listSalaryAdvances').mockResolvedValue([]);
    const loanSpy = vi.spyOn(payrollRepository, 'listEmployeeLoans').mockResolvedValue([]);
    expect(
      (await request(app).get('/api/v1/payroll/my-structure').set('Authorization', `Bearer ${TOKENS.emp}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/payroll/my-advances').set('Authorization', `Bearer ${TOKENS.emp}`)).status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/payroll/my-loans').set('Authorization', `Bearer ${TOKENS.emp}`)).status,
    ).toBe(200);
    expect(structSpy).toHaveBeenCalledWith(IDS.empId);
    expect(advSpy).toHaveBeenCalledWith(IDS.empId);
    expect(loanSpy).toHaveBeenCalledWith(IDS.empId);
  });

  it('supports attendance self-service, half-day punch collision fix, field GPS enforcement, and optimistic lock 409', async () => {
    const app = createApp();
    vi.spyOn(hrRepository, 'findEmployeeByUserId').mockResolvedValue({
      id: IDS.empId,
      employeeCode: 'EMP-0101',
      fullName: 'Field Employee',
      assignedShiftId: null,
    } as never);
    vi.spyOn(hrRepository, 'findEmployeeById').mockResolvedValue({
      id: IDS.empId,
      employeeCode: 'EMP-0101',
      fullName: 'Field Employee',
    } as never);

    // 1. Half-day approved leave record without checkInAt is allowed to punch in
    vi.spyOn(attendanceRepository, 'findAttendanceByEmployeeAndDate').mockResolvedValue({
      id: IDS.attId,
      employeeId: IDS.empId,
      attendanceDate: '2026-12-08',
      status: 'half_day',
      checkInAt: null,
      checkOutAt: null,
      isFieldVisit: false,
      updatedAt: new Date('2026-12-08T04:00:00.000Z'),
    } as never);
    vi.spyOn(hrService, 'getHrSettings').mockResolvedValue({
      probationDefaultDays: 90,
      noticePeriodDefaultDays: 30,
      documentExpiryReminderDays: 30,
      certificationExpiryReminderDays: 45,
      birthdayAlertsEnabled: true,
      anniversaryAlertsEnabled: true,
      autoMarkAbsentCutoffTime: '12:00',
      fieldVisitGpsRequired: true,
    });

    // Enforce GPS coordinates when fieldVisitGpsRequired = true
    const missingGpsRes = await request(app)
      .post('/api/v1/attendance/me/check-in')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ isFieldVisit: true });
    expect(missingGpsRes.status).toBe(422);

    vi.spyOn(attendanceRepository, 'checkIn').mockResolvedValue({
      id: IDS.attId,
      employeeId: IDS.empId,
      attendanceDate: '2026-12-08',
      status: 'half_day',
      checkInAt: new Date('2026-12-08T04:30:00.000Z'),
      isFieldVisit: true,
      updatedAt: new Date('2026-12-08T04:30:00.000Z'),
    } as never);
    vi.spyOn(locationService, 'recordActionLocationEvent').mockResolvedValue({
      id: 'loc-1',
      geofenceStatus: 'within_geofence',
      distanceFromSiteMeters: 42,
      isMockLocation: false,
      capturedAt: '2026-12-08T04:30:00.000Z',
    });

    const halfDayCheckInRes = await request(app)
      .post('/api/v1/attendance/me/check-in')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ isFieldVisit: true, latitude: 23.0225, longitude: 72.5714 });
    expect(halfDayCheckInRes.status).toBe(201);
    expect(halfDayCheckInRes.body.data.locationEvent.geofenceStatus).toBe('within_geofence');

    // 2. Optimistic concurrency conflict (409) on check-out when expectedUpdatedAt is stale
    vi.spyOn(attendanceRepository, 'findAttendanceByEmployeeAndDate').mockResolvedValue({
      id: IDS.attId,
      employeeId: IDS.empId,
      checkInAt: new Date('2026-12-08T04:30:00.000Z'),
      checkOutAt: null,
      isFieldVisit: false,
      updatedAt: new Date('2026-12-08T05:00:00.000Z'),
    } as never);
    vi.spyOn(attendanceRepository, 'findAttendanceById').mockResolvedValue({
      id: IDS.attId,
      employeeId: IDS.empId,
      checkInAt: new Date('2026-12-08T04:30:00.000Z'),
      checkOutAt: null,
      isFieldVisit: false,
      updatedAt: new Date('2026-12-08T05:00:00.000Z'),
    } as never);

    const staleCheckOut = await request(app)
      .post('/api/v1/attendance/me/check-out')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ expectedUpdatedAt: '2026-12-08T04:00:00.000Z' });
    expect(staleCheckOut.status).toBe(409);
  });

  it('validates Haversine geofence calculation and capturedAt timestamp bounds', () => {
    const dist = haversineDistanceMeters(23.0225, 72.5714, 23.0225, 72.5714);
    expect(dist).toBe(0);
    const farDist = haversineDistanceMeters(23.0225, 72.5714, 23.05, 72.6);
    expect(farDist).toBeGreaterThan(4000);

    const tenMinutesFuture = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    expect(() => validateCapturedAtBounds(tenMinutesFuture)).toThrow(/future/i);

    const fortyDaysPast = new Date(Date.now() - 40 * 86_400_000).toISOString();
    expect(() => validateCapturedAtBounds(fortyDaysPast)).toThrow(/30 days/i);
  });

  it('enforces scoped customer site/elevator details, AMC visit detail & PDF, task comment ownership, and Expo mobile push dispatch', async () => {
    const app = createApp();

    // 1. /tasks/my forces scope='my' and updatedAfter forwarding
    const listSpy = vi.spyOn(tasksRepository, 'list').mockResolvedValue({ items: [], totalItems: 0 });
    const myTasksRes = await request(app)
      .get('/api/v1/tasks/my?updatedAfter=2026-12-01T00:00:00.000Z')
      .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
    expect(myTasksRes.status).toBe(200);
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'my',
        updatedAfter: '2026-12-01T00:00:00.000Z',
      }),
      expect.anything(),
    );

    // 2. Task comment edit/delete blocked for non-author technician
    vi.spyOn(tasksRepository, 'findDetailById').mockResolvedValue({
      id: IDS.taskId,
      taskNumber: 'TSK-0001',
      title: 'AMC Check',
      status: 'in_progress',
      priority: 'normal',
      taskCategory: 'field_service',
      taskType: 'amc_service',
      dueDate: '2026-12-10',
      siteId: IDS.siteId,
      teamLeaderEmployeeId: IDS.otherTechEmpId,
      supervisorEmployeeId: null,
      assignees: [
        { employeeId: IDS.otherTechEmpId, employeeCode: 'E2', fullName: 'Other', role: 'lead', acceptanceStatus: 'accepted', acceptanceRemarks: null, respondedAt: null, isPrimary: true },
        { employeeId: IDS.techEmpId, employeeCode: 'E1', fullName: 'Tech', role: 'helper', acceptanceStatus: 'accepted', acceptanceRemarks: null, respondedAt: null, isPrimary: false },
      ],
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T01:00:00.000Z',
      history: [],
      comments: [],
      attachments: [],
      subtasks: [],
      dependencies: [],
      schedules: [],
      siteVisits: [],
      progressUpdates: [],
      checklists: [],
      materialRequests: [],
      customerConfirmations: [],
    } as never);
    vi.spyOn(tasksRepository, 'findScopeCandidate').mockResolvedValue({
      id: IDS.taskId,
      createdBy: null,
      departmentId: null,
      teamLeaderEmployeeId: IDS.otherTechEmpId,
      supervisorEmployeeId: null,
      assigneeEmployeeIds: [IDS.otherTechEmpId, IDS.techEmpId],
    });
    vi.spyOn(tasksScope, 'resolveTaskAccessScope').mockResolvedValue({
      userId: IDS.otherTechUser,
      roleCodes: ['technician'],
      permissions: new Set(['tasks.read', 'tasks.update']),
      isFullTaskAdmin: false,
      isDepartmentManager: false,
      canApproveTasks: false,
      ownEmployeeId: IDS.otherTechEmpId,
      managedDepartmentIds: [],
      teamEmployeeIds: [],
    });
    vi.spyOn(tasksRepository, 'findCommentById').mockResolvedValue({
      id: IDS.commentId,
      taskId: IDS.taskId,
      authorUserId: IDS.techUser, // authored by techUser, NOT otherTechUser!
      comment: 'Original note',
      isInternal: true,
      parentCommentId: null,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date(),
    });

    const crossEditRes = await request(app)
      .patch(`/api/v1/tasks/${IDS.taskId}/comments/${IDS.commentId}`)
      .set('Authorization', `Bearer ${TOKENS.techOther}`)
      .send({ comment: 'Tampered note' });
    expect(crossEditRes.status).toBe(403);

    // 3. Site detail & AMC visit detail / PDF allowed for assigned tech & denied (403) for unrelated tech
    vi.spyOn(customersRepository, 'findSiteById').mockResolvedValue({
      id: IDS.siteId,
      customerId: IDS.customerId,
      siteCode: 'SITE-0001',
      siteName: 'Revotek Tower',
      address: 'SG Highway',
      city: 'Ahmedabad',
      latitude: '23.0225000',
      longitude: '72.5714000',
      geofenceRadiusMeters: 250,
    } as never);
    vi.spyOn(customersScope, 'getTechnicianCustomerIds').mockImplementation(async (empId) =>
      empId === IDS.techEmpId ? [IDS.customerId] : [],
    );
    vi.spyOn(customersScope, 'resolveCustomerAccessScope').mockImplementation(async (auth) => ({
      userId: auth.user.id,
      roleCodes: ['technician'],
      permissions: new Set(auth.permissions),
      isFullCustomerAdmin: false,
      isSalesExecutive: false,
      isCustomerCare: false,
      isTechnician: true,
      isAccountant: false,
      canViewFinance: false,
      canViewTaxIdentity: false,
      canViewConfidentialDocs: false,
      canBlacklist: false,
      ownEmployeeId: auth.user.id === IDS.techUser ? IDS.techEmpId : IDS.otherTechEmpId,
      technicianCustomerIds: auth.user.id === IDS.techUser ? [IDS.customerId] : [],
      salesAllowedLeadCustomerIds: null,
    }));
    vi.spyOn(customersRepository, 'findCustomerById').mockResolvedValue({
      id: IDS.customerId,
      companyName: 'Revotek Heights Co-op',
    } as never);
    vi.spyOn(customersRepository, 'listElevators').mockResolvedValue({ items: [], totalItems: 0 });

    const deniedSite = await request(app)
      .get(`/api/v1/customers/sites/${IDS.siteId}`)
      .set('Authorization', `Bearer ${TOKENS.techOther}`);
    expect(deniedSite.status).toBe(403);

    const allowedSite = await request(app)
      .get(`/api/v1/customers/sites/${IDS.siteId}`)
      .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
    expect(allowedSite.status).toBe(200);
    expect(allowedSite.body.data.geofenceRadiusMeters).toBe(250);

    vi.spyOn(amcRepository, 'findVisitDetailById').mockResolvedValue({
      visit: {
        id: IDS.visitId,
        visitNumber: 'AMCV-0001',
        visitGroupCode: null,
        amcContractId: IDS.contractId,
        elevatorId: IDS.elevatorId,
        visitType: 'preventive_maintenance',
        status: 'completed',
        scheduledDate: '2026-12-08',
        completedDate: '2026-12-08',
        assignedEmployeeId: IDS.techEmpId,
        linkedTaskId: IDS.taskId,
        technicianSummary: 'Lubricated rails and checked door sensors',
        elevatorConditionOnExit: 'Normal Operation',
        checklistSummary: { total: 10, completed: 10, skipped: 0, pending: 0 },
        customerConfirmed: true,
        verifiedByUserId: null,
        verifiedAt: null,
        verificationRemarks: null,
        remarks: 'All okay',
        updatedAt: new Date('2026-12-08T08:00:00.000Z'),
      },
      contract: {
        id: IDS.contractId,
        contractNumber: 'AMC-2026-0001',
        planType: 'comprehensive',
        customerId: IDS.customerId,
        siteId: IDS.siteId,
        technicianEmployeeId: IDS.techEmpId,
        backupTechnicianEmployeeId: null,
        salesOwnerId: null,
        createdBy: null,
      },
      customerName: 'Revotek Heights Co-op',
      siteName: 'Revotek Tower',
      siteAddress: 'SG Highway',
      elevatorCode: 'ELV-0001',
      elevatorName: 'Passenger Lift A',
      technicianName: 'Tech One',
      linkedTask: { id: IDS.taskId, taskNumber: 'TSK-0001', status: 'completed' },
    } as never);

    const deniedVisit = await request(app)
      .get(`/api/v1/amc/visits/${IDS.visitId}`)
      .set('Authorization', `Bearer ${TOKENS.techOther}`);
    expect(deniedVisit.status).toBe(403);

    const allowedVisit = await request(app)
      .get(`/api/v1/amc/visits/${IDS.visitId}`)
      .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
    expect(allowedVisit.status).toBe(200);
    expect(allowedVisit.body.data.linkedTaskNumber).toBe('TSK-0001');

    const pdfRes = await request(app)
      .get(`/api/v1/amc/visits/${IDS.visitId}/service-report/pdf`)
      .set('Authorization', `Bearer ${TOKENS.techAssigned}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    // 4. Expo Push delivery & OpenAPI spec coverage
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: [{ status: 'ok', id: 'expo-ticket-1' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const pushOutcome = await dispatchPushRelayChannel({
      platform: 'mobile_push',
      devices: [
        {
          platform: 'ios',
          deviceId: 'ios-15',
          endpoint: null,
          pushToken: 'ExponentPushToken[test-ios-token]',
          p256dh: null,
          authKey: null,
        },
        {
          platform: 'android',
          deviceId: 'android-14',
          endpoint: null,
          pushToken: 'ExponentPushToken[test-android-token]',
          p256dh: null,
          authKey: null,
        },
      ],
      title: 'New AMC Visit',
      body: 'Visit AMCV-0001 assigned',
      actionPath: `/tasks?taskId=${IDS.taskId}`,
      data: { relatedEntityId: IDS.taskId },
    });
    expect(pushOutcome.ok).toBe(true);
    expect(pushOutcome.providerName).toBe('expo_push');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/send',
      expect.objectContaining({ method: 'POST' }),
    );

    expect(openApiSpec.paths).toHaveProperty('/auth/refresh');
    expect(openApiSpec.paths).toHaveProperty('/dashboard/my');
    expect(openApiSpec.paths).toHaveProperty('/hr/me');
    expect(openApiSpec.paths).toHaveProperty('/attendance/me/check-in');
    expect(openApiSpec.paths).toHaveProperty('/tasks/my');
    expect(openApiSpec.paths).toHaveProperty('/amc/visits/{visitId}/service-report/pdf');
  });

  it('lists/revokes device sessions, supports logout-all, and enforces Idempotency-Key replay vs 409 payload mismatch', async () => {
    const app = createApp();
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();
    vi.spyOn(authRepository, 'listActiveUserSessions').mockResolvedValue([
      {
        id: IDS.sessionId1,
        deviceType: 'mobile_android',
        deviceId: 'android-pixel-8',
        deviceLabel: 'Pixel 8 Work',
        ipAddress: '127.0.0.1',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        lastRefreshedAt: null,
        createdAt: new Date().toISOString(),
        isCurrent: true,
      },
    ]);
    vi.spyOn(authRepository, 'revokeUserSessionOwned').mockResolvedValue(true);
    const revokeAllSpy = vi.spyOn(authRepository, 'revokeAllUserSessions').mockResolvedValue();

    const listSessionsRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(listSessionsRes.status).toBe(200);
    expect(listSessionsRes.body.data).toHaveLength(1);

    const revokeOneRes = await request(app)
      .delete(`/api/v1/auth/sessions/${IDS.sessionId1}`)
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(revokeOneRes.status).toBe(200);

    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(logoutAllRes.status).toBe(200);
    expect(revokeAllSpy).toHaveBeenCalledWith(IDS.empUser, 'logout_all');

    // In-memory store simulating mobile_idempotency_keys DB rows
    let savedRecord: {
      id: string;
      requestHash: string;
      status: string;
      responseStatus: number | null;
      responseBody: unknown;
      expiresAt: Date;
    } | null = null;

    const fakeDb = {
      insert: () => ({
        values: (vals: { requestHash: string; expiresAt: Date }) => ({
          onConflictDoNothing: () => ({
            returning: async () => {
              if (savedRecord) return [];
              savedRecord = {
                id: 'idem-row-1',
                requestHash: vals.requestHash,
                status: 'in_progress',
                responseStatus: null,
                responseBody: null,
                expiresAt: vals.expiresAt,
              };
              return [{ id: 'idem-row-1' }];
            },
          }),
        }),
      }),
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => (savedRecord ? [savedRecord] : []),
          }),
        }),
      }),
      update: () => ({
        set: (patch: { status: string; responseStatus: number; responseBody: unknown }) => ({
          where: async () => {
            if (savedRecord) {
              savedRecord.status = patch.status;
              savedRecord.responseStatus = patch.responseStatus;
              savedRecord.responseBody = patch.responseBody;
            }
          },
        }),
      }),
      delete: () => ({
        where: async () => {
          savedRecord = null;
        },
      }),
    };
    vi.spyOn(dbModule, 'getDb').mockReturnValue(fakeDb as never);

    vi.spyOn(hrRepository, 'findEmployeeByUserId').mockResolvedValue({
      id: IDS.empId,
      employeeCode: 'EMP-0101',
      fullName: 'Field Employee',
      assignedShiftId: null,
    } as never);
    vi.spyOn(hrRepository, 'findEmployeeById').mockResolvedValue({
      id: IDS.empId,
      employeeCode: 'EMP-0101',
      fullName: 'Field Employee',
    } as never);
    vi.spyOn(attendanceRepository, 'findAttendanceByEmployeeAndDate').mockResolvedValue(null);
    const checkInSpy = vi.spyOn(attendanceRepository, 'checkIn').mockResolvedValue({
      id: IDS.attId,
      employeeId: IDS.empId,
      attendanceDate: '2026-12-08',
      status: 'present',
      checkInAt: new Date('2026-12-08T04:00:00.000Z'),
      isFieldVisit: false,
      updatedAt: new Date('2026-12-08T04:00:00.000Z'),
    } as never);

    const first = await request(app)
      .post('/api/v1/attendance/me/check-in')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .set('Idempotency-Key', 'offline-punch-001')
      .send({ isFieldVisit: false, notes: 'Office arrival' });
    expect(first.status).toBe(201);
    expect(checkInSpy).toHaveBeenCalledTimes(1);

    const replay = await request(app)
      .post('/api/v1/attendance/me/check-in')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .set('Idempotency-Key', 'offline-punch-001')
      .send({ isFieldVisit: false, notes: 'Office arrival' });
    expect(replay.status).toBe(201);
    expect(replay.headers['x-idempotent-replay']).toBe('true');
    expect(replay.body.data.id).toBe(IDS.attId);
    expect(checkInSpy).toHaveBeenCalledTimes(1); // handler NOT re-invoked

    const mismatch = await request(app)
      .post('/api/v1/attendance/me/check-in')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .set('Idempotency-Key', 'offline-punch-001')
      .send({ isFieldVisit: true, notes: 'Modified payload' });
    expect(mismatch.status).toBe(409);
  });

  it('HIGH-01: preserves idle Bearer session when refresh window is still valid and only revokes expired web/refresh sessions', async () => {
    const app = createApp();
    const revokeSpy = vi.spyOn(authRepository, 'revokeSessionById').mockResolvedValue();
    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue({
      ...DEFAULT_SECURITY_POLICY,
      sessionTimeoutMinutes: 60,
    });

    const staleTime = new Date(Date.now() - 120 * 60_000);
    const bearerHash = hashSessionToken('idle-mobile-access');
    const cookieHash = hashSessionToken('idle-web-cookie');

    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash === bearerHash) {
        return {
          ...makeAuthContext(IDS.empUser, 'employee', ['attendance.read']),
          sessionLastSeenAt: staleTime,
          sessionRefreshExpiresAt: new Date(Date.now() + 29 * 86_400_000),
        };
      }
      if (hash === cookieHash) {
        return {
          ...makeAuthContext(IDS.empUser, 'employee', ['attendance.read']),
          sessionId: 'web-session-id',
          sessionLastSeenAt: staleTime,
          sessionRefreshExpiresAt: null,
        };
      }
      return null;
    });

    const mobileRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer idle-mobile-access');
    expect(mobileRes.status).toBe(401);
    expect(revokeSpy).not.toHaveBeenCalled();

    const webRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', ['revotek_session=idle-web-cookie']);
    expect(webRes.status).toBe(401);
    expect(revokeSpy).toHaveBeenCalledWith('web-session-id');
  });

  it('MEDIUM-03: login rate limiter throttles by hashed identifier/email across IPs without cross-user NAT lockout', async () => {
    process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
    resetEnvCache();

    const rateApp = express();
    rateApp.set('trust proxy', true);
    rateApp.use(express.json());
    rateApp.use('/auth', createAuthRouter());
    rateApp.use(errorHandler);

    vi.spyOn(adminSecurityService, 'getSecurityPolicy').mockResolvedValue(DEFAULT_SECURITY_POLICY);
    vi.spyOn(authRepository, 'findUserByEmail').mockResolvedValue(null);
    vi.spyOn(authRepository, 'findUserByLoginIdentifier').mockResolvedValue(null);
    vi.spyOn(authRepository, 'insertLoginEvent').mockResolvedValue();

    // 15 failed identifier attempts from rotating mobile IPs trigger account 429 on 16th attempt
    for (let i = 0; i < 15; i += 1) {
      const attempt = await request(rateApp)
        .post('/auth/login')
        .set('X-Forwarded-For', `198.51.100.${i + 1}`)
        .send({ identifier: '  EMP-0420  ', password: 'wrong-password' });
      expect(attempt.status).toBe(401);
    }

    const throttled = await request(rateApp)
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.99')
      .send({ identifier: 'emp-0420', password: 'wrong-password' });
    expect(throttled.status).toBe(429);
    expect(throttled.body.error.code).toBe('LOGIN_RATE_LIMIT');

    // Legacy email field shares the same canonical normalized account limit
    for (let i = 0; i < 15; i += 1) {
      const emailAttempt = await request(rateApp)
        .post('/auth/login')
        .set('X-Forwarded-For', `198.51.101.${i + 1}`)
        .send({ email: 'SharedNat@Revotek.in', password: 'wrong-password' });
      expect(emailAttempt.status).toBe(401);
    }
    const emailThrottled = await request(rateApp)
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.100')
      .send({ identifier: 'sharednat@revotek.in', password: 'wrong-password' });
    expect(emailThrottled.status).toBe(429);

    // Different user sharing the same office NAT IP as earlier requests is NOT blocked
    const otherUserAttempt = await request(rateApp)
      .post('/auth/login')
      .set('X-Forwarded-For', '198.51.100.1')
      .send({ identifier: '+919876500001', password: 'wrong-password' });
    expect(otherUserAttempt.status).toBe(401);

    // Malformed payload (non-string email/identifier) returns 422 validation error, never 500
    const malformed = await request(rateApp)
      .post('/auth/login')
      .set('X-Forwarded-For', '198.51.100.250')
      .send({ identifier: { nested: true }, password: 'wrong' });
    expect(malformed.status).toBe(422);
  });

  it('MEDIUM-05 & LOW-01 & LOW-02: maps 23505 check-in conflicts to 409, handles idempotency DB failures safely, and preserves 500 KB media cap', async () => {
    // 1. LOW-02: preserve 500 KB media upload guardrail
    expect(MAX_IMAGE_UPLOAD_BYTES).toBe(500 * 1024);

    // 2. MEDIUM-05: 23505 on attendance insert maps cleanly to 409 ConflictError
    const selectMock = vi
      .fn()
      .mockReturnValueOnce({
        from: () => ({
          where: () => ({
            limit: async () => [{ assignedShiftId: null }],
          }),
        }),
      })
      .mockReturnValueOnce({
        from: () => ({
          where: () => ({
            limit: async () => [],
          }),
        }),
      });
    vi.spyOn(dbModule, 'getDb').mockReturnValue({
      select: selectMock,
      insert: () => ({
        values: () => ({
          returning: async () => {
            const pgErr = new Error('duplicate key value violates unique constraint');
            Object.assign(pgErr, {
              cause: { code: '23505', constraint: 'uq_attendance_employee_date' },
            });
            throw pgErr;
          },
        }),
      }),
    } as never);

    await expect(
      attendanceRepository.checkIn(
        {
          employeeId: IDS.empId,
          attendanceDate: '2026-12-08',
          isFieldVisit: false,
          status: 'present',
        },
        IDS.empUser,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    // 3. LOW-01: failed DB persist in withMobileIdempotency still responds cleanly without unhandledRejection
    const fakeIdemDb = {
      insert: () => ({
        values: () => ({
          onConflictDoNothing: () => ({
            returning: async () => [{ id: 'idem-err-1' }],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            throw new Error('simulated transient persist failure');
          },
        }),
      }),
      delete: () => ({
        where: async () => {},
      }),
    };
    vi.spyOn(dbModule, 'getDb').mockReturnValue(fakeIdemDb as never);

    const idemApp = express();
    idemApp.use(express.json());
    idemApp.post(
      '/test-idem',
      (req, _res, next) => {
        setAuthContext(req, {
          ...makeAuthContext(IDS.empUser, 'employee', []),
          authScheme: 'bearer',
        });
        next();
      },
      withMobileIdempotency(),
      (_req, res) => {
        res.status(201).json({ success: true, ok: true });
      },
    );

    const res = await request(idemApp)
      .post('/test-idem')
      .set('Idempotency-Key', 'err-resilient-key')
      .send({ sample: 1 });
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
  });
});
