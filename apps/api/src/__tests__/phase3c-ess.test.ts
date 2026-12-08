import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as dbModule from '../db/index.js';
import { attendanceRepository } from '../modules/attendance/attendance.repository.js';
import * as auditService from '../modules/audit/audit.service.js';
import type { AuthContext } from '../modules/auth/auth.context.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { dashboardRepository } from '../modules/dashboard/dashboard.repository.js';
import { essRepository } from '../modules/ess/ess.repository.js';
import { hrRepository } from '../modules/hr/hr.repository.js';
import { hrScopeRepository } from '../modules/hr/hr.scope.js';
import { notificationsRepository } from '../modules/notifications/notifications.repository.js';

const TOKENS = {
  emp: 'p3c-emp-token',
  otherEmp: 'p3c-other-emp-token',
  hrAdmin: 'p3c-hr-admin-token',
  salesMgr: 'p3c-sales-mgr-token',
} as const;

const IDS = {
  empUser: '12000000-0000-4000-8000-000000000001',
  otherUser: '12000000-0000-4000-8000-000000000002',
  hrUser: '12000000-0000-4000-8000-000000000003',
  salesUser: '12000000-0000-4000-8000-000000000004',
  empId: '23000000-0000-4000-8000-000000000001',
  otherEmpId: '23000000-0000-4000-8000-000000000002',
  hrEmpId: '23000000-0000-4000-8000-000000000003',
  salesEmpId: '23000000-0000-4000-8000-000000000004',
  deptEng: '34000000-0000-4000-8000-000000000001',
  deptSales: '34000000-0000-4000-8000-000000000002',
  reqId: '45000000-0000-4000-8000-000000000001',
  annId: '56000000-0000-4000-8000-000000000001',
  annDraftId: '56000000-0000-4000-8000-000000000002',
  shiftId: '67000000-0000-4000-8000-000000000001',
  mediaId: '78000000-0000-4000-8000-000000000001',
} as const;

function makeAuth(tokenHash: string): AuthContext | null {
  if (tokenHash === hashSessionToken(TOKENS.emp)) {
    return {
      sessionId: 'sess-emp',
      csrfToken: 'csrf-emp',
      expiresAt: new Date(Date.now() + 3600_000),
      user: {
        id: IDS.empUser,
        email: 'emp@revotek.in',
        fullName: 'Aarav Employee',
        phone: '+919876543210',
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: null,
      },
      roles: [{ id: 'role-emp', code: 'employee', name: 'Employee' }],
      permissions: ['hr.read', 'attendance.read', 'attendance.create', 'leave.read', 'leave.create', 'payslips.read', 'media.upload', 'notifications.read'],
    };
  }
  if (tokenHash === hashSessionToken(TOKENS.otherEmp)) {
    return {
      sessionId: 'sess-other',
      csrfToken: 'csrf-other',
      expiresAt: new Date(Date.now() + 3600_000),
      user: {
        id: IDS.otherUser,
        email: 'other@revotek.in',
        fullName: 'Vikram Other',
        phone: '+919876543211',
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: null,
      },
      roles: [{ id: 'role-emp', code: 'employee', name: 'Employee' }],
      permissions: ['hr.read', 'attendance.read', 'attendance.create', 'media.upload'],
    };
  }
  if (tokenHash === hashSessionToken(TOKENS.hrAdmin)) {
    return {
      sessionId: 'sess-hr',
      csrfToken: 'csrf-hr',
      expiresAt: new Date(Date.now() + 3600_000),
      user: {
        id: IDS.hrUser,
        email: 'hr@revotek.in',
        fullName: 'Meera HR',
        phone: '+919876543212',
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: null,
      },
      roles: [{ id: 'role-hr', code: 'hr_manager', name: 'HR Manager' }],
      permissions: ['hr.read', 'employees.read', 'employees.update', 'hr.settings.update', 'notifications.manage'],
    };
  }
  if (tokenHash === hashSessionToken(TOKENS.salesMgr)) {
    return {
      sessionId: 'sess-sales',
      csrfToken: 'csrf-sales',
      expiresAt: new Date(Date.now() + 3600_000),
      user: {
        id: IDS.salesUser,
        email: 'sales@revotek.in',
        fullName: 'Rohan Sales',
        phone: '+919876543213',
        status: 'active',
        mustChangePassword: false,
        lastLoginAt: null,
      },
      roles: [{ id: 'role-sales', code: 'sales_manager', name: 'Sales Manager' }],
      permissions: ['dashboard.read', 'crm.read', 'notifications.read'],
    };
  }
  return null;
}

describe('Phase 3C — ESS Requests, Announcements, Self Attendance & Media Scoping', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('AUTH_SECRET', 'phase3c-secret-key-for-testing-only-32chars');
    vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'revotek-test');
    vi.stubEnv('CLOUDINARY_API_KEY', '123456789');
    vi.stubEnv('CLOUDINARY_API_SECRET', 'cloudinary-test-secret');
    resetEnvCache();

    vi.spyOn(dbModule, 'getDb').mockReturnValue({} as never);
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue(undefined as never);

    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(
      async (tokenHash: string) => makeAuth(tokenHash),
    );

    vi.spyOn(hrRepository, 'findEmployeeByUserId').mockImplementation(async (userId: string) => {
      if (userId === IDS.empUser) {
        return {
          id: IDS.empId,
          employeeCode: 'REV-101',
          fullName: 'Aarav Employee',
          departmentId: IDS.deptEng,
          assignedShiftId: IDS.shiftId,
        } as never;
      }
      if (userId === IDS.otherUser) {
        return {
          id: IDS.otherEmpId,
          employeeCode: 'REV-102',
          fullName: 'Vikram Other',
          departmentId: IDS.deptEng,
          assignedShiftId: null,
        } as never;
      }
      if (userId === IDS.hrUser) {
        return {
          id: IDS.hrEmpId,
          employeeCode: 'REV-103',
          fullName: 'Meera HR',
          departmentId: IDS.deptEng,
          assignedShiftId: null,
        } as never;
      }
      if (userId === IDS.salesUser) {
        return {
          id: IDS.salesEmpId,
          employeeCode: 'REV-104',
          fullName: 'Rohan Sales',
          departmentId: IDS.deptSales,
          assignedShiftId: IDS.shiftId,
        } as never;
      }
      return null;
    });

    vi.spyOn(hrScopeRepository, 'findUserEmployeeScope').mockImplementation(async (userId: string) => ({
      ownEmployeeId:
        userId === IDS.empUser
          ? IDS.empId
          : userId === IDS.otherUser
            ? IDS.otherEmpId
            : userId === IDS.hrUser
              ? IDS.hrEmpId
              : IDS.salesEmpId,
      managedDepartmentIds: [],
      teamEmployeeIds: [],
    }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it('creates, lists, comments, cancels own Employee Requests and enforces ownership + HR review separation', async () => {
    const app = createApp();

    const sampleRequest = {
      id: IDS.reqId,
      requestNumber: 'ESS-202612-ABCDEF',
      employeeId: IDS.empId,
      employeeCode: 'REV-101',
      employeeName: 'Aarav Employee',
      userId: IDS.empUser,
      category: 'profile_correction' as const,
      subject: 'Update work location',
      description: 'Relocated to Pune hub office.',
      requestedDataJson: { field: 'workLocation', requestedValue: 'Pune Hub' },
      attachmentMediaId: null,
      status: 'pending' as const,
      reviewedByUserId: null,
      reviewedByName: null,
      reviewedAt: null,
      hrRemarks: null,
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
    };

    const createSpy = vi.spyOn(essRepository, 'createRequest').mockResolvedValue(sampleRequest);
    const listSpy = vi
      .spyOn(essRepository, 'listRequests')
      .mockResolvedValue({ items: [sampleRequest], totalItems: 1 });
    vi.spyOn(essRepository, 'findRequestById').mockResolvedValue(sampleRequest);
    vi.spyOn(essRepository, 'listRequestComments').mockResolvedValue([]);
    vi.spyOn(essRepository, 'reviewRequest').mockResolvedValue({
      ...sampleRequest,
      status: 'approved',
      hrRemarks: 'Verified with regional head.',
    });
    vi.spyOn(essRepository, 'cancelRequest').mockResolvedValue({
      ...sampleRequest,
      status: 'cancelled',
    });

    // 1. Employee creates a profile_correction request
    const createRes = await request(app)
      .post('/api/v1/hr/requests')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({
        category: 'profile_correction',
        subject: 'Update work location',
        description: 'Relocated to Pune hub office.',
        requestedDataJson: { field: 'workLocation', requestedValue: 'Pune Hub' },
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.requestNumber).toBe('ESS-202612-ABCDEF');
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: IDS.empId, userId: IDS.empUser }),
    );

    // 2. Non-HR cannot bypass ownership via ?scope=all
    const listEmpRes = await request(app)
      .get('/api/v1/hr/requests?scope=all')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(listEmpRes.status).toBe(200);
    expect(listSpy).toHaveBeenCalledWith(
      expect.objectContaining({ onlyEmployeeId: IDS.empId }),
    );

    // 3. Another employee cannot read or cancel someone else's request
    const otherDetailRes = await request(app)
      .get(`/api/v1/hr/requests/${IDS.reqId}`)
      .set('Authorization', `Bearer ${TOKENS.otherEmp}`);
    expect(otherDetailRes.status).toBe(403);

    const otherCancelRes = await request(app)
      .post(`/api/v1/hr/requests/${IDS.reqId}/cancel`)
      .set('Authorization', `Bearer ${TOKENS.otherEmp}`);
    expect(otherCancelRes.status).toBe(403);

    // 4. Regular employee cannot call HR review endpoint (403)
    const empReviewRes = await request(app)
      .post(`/api/v1/hr/requests/${IDS.reqId}/review`)
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ status: 'approved' });
    expect(empReviewRes.status).toBe(403);

    // 5. HR Manager reviews employee request successfully
    const hrReviewRes = await request(app)
      .post(`/api/v1/hr/requests/${IDS.reqId}/review`)
      .set('Authorization', `Bearer ${TOKENS.hrAdmin}`)
      .send({ status: 'approved', hrRemarks: 'Verified with regional head.' });
    expect(hrReviewRes.status).toBe(200);
    expect(hrReviewRes.body.data.status).toBe('approved');
  });

  it('enforces HR/Admin-only announcement publishing, dept visibility, and per-employee read receipts', async () => {
    const app = createApp();

    const publishedAnn = {
      id: IDS.annId,
      title: 'Annual Safety Drill',
      body: 'Mandatory safety orientation this Friday.',
      category: 'safety_notice' as const,
      priority: 'important' as const,
      isPinned: true,
      targetDepartmentId: IDS.deptEng,
      targetDepartmentName: 'Engineering',
      targetRoleCode: null,
      attachmentMediaId: null,
      status: 'published' as const,
      publishedAt: '2026-12-08T08:00:00.000Z',
      expiresAt: null,
      createdByName: 'Meera HR',
      createdAt: '2026-12-08T08:00:00.000Z',
      updatedAt: '2026-12-08T08:00:00.000Z',
      isRead: false,
      readAt: null,
    };

    const listAnnSpy = vi.spyOn(essRepository, 'listAnnouncements').mockResolvedValue({
      items: [publishedAnn],
      totalItems: 1,
      unreadCount: 1,
    });
    vi.spyOn(essRepository, 'findAnnouncementById').mockImplementation(async (id: string) =>
      id === IDS.annDraftId ? { ...publishedAnn, id: IDS.annDraftId, status: 'draft' } : publishedAnn,
    );
    vi.spyOn(essRepository, 'createAnnouncement').mockResolvedValue(publishedAnn);
    vi.spyOn(essRepository, 'markAnnouncementRead').mockResolvedValue({
      announcementId: IDS.annId,
      isRead: true,
      readAt: '2026-12-08T12:00:00.000Z',
    });

    // 1. Regular employee cannot create announcements or query manage scope
    const empCreate = await request(app)
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({ title: 'Unauthorized', body: 'Should fail cleanly' });
    expect(empCreate.status).toBe(403);

    const empManageList = await request(app)
      .get('/api/v1/announcements?scope=manage')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(empManageList.status).toBe(403);

    // 2. HR publishes announcement
    const hrCreate = await request(app)
      .post('/api/v1/announcements')
      .set('Authorization', `Bearer ${TOKENS.hrAdmin}`)
      .send({
        title: 'Annual Safety Drill',
        body: 'Mandatory safety orientation this Friday.',
        category: 'safety_notice',
        priority: 'important',
        isPinned: true,
        targetDepartmentId: IDS.deptEng,
        publishNow: true,
      });
    expect(hrCreate.status).toBe(201);

    // 3. Employee feed loads with user department scoping & unread count
    const feedRes = await request(app)
      .get('/api/v1/announcements')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.data.unreadCount).toBe(1);
    expect(listAnnSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: IDS.empUser,
        userDepartmentId: IDS.deptEng,
        isManageMode: false,
      }),
    );

    // 4. Draft announcement is hidden (404) from employees
    const draftRes = await request(app)
      .get(`/api/v1/announcements/${IDS.annDraftId}`)
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(draftRes.status).toBe(404);

    // 5. Department-targeted announcement blocks employee from another department (403)
    const wrongDeptRes = await request(app)
      .get(`/api/v1/announcements/${IDS.annId}`)
      .set('Authorization', `Bearer ${TOKENS.salesMgr}`);
    expect(wrongDeptRes.status).toBe(403);

    // 6. Matching employee marks announcement read
    const markReadRes = await request(app)
      .post(`/api/v1/announcements/${IDS.annId}/read`)
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(markReadRes.status).toBe(200);
    expect(markReadRes.body.data.isRead).toBe(true);
  });

  it('serves self-scoped /attendance/me/records, /me/correction-requests, /me/schedule across roles without spoofing', async () => {
    const app = createApp();

    const listAttSpy = vi
      .spyOn(attendanceRepository, 'listAttendance')
      .mockResolvedValue({ items: [], totalItems: 0 });
    vi.spyOn(attendanceRepository, 'listCorrectionRequests').mockResolvedValue([]);
    const createCorrSpy = vi
      .spyOn(attendanceRepository, 'createCorrectionRequest')
      .mockResolvedValue({
        id: '89000000-0000-4000-8000-000000000001',
        attendanceRecordId: null,
        employeeId: IDS.salesEmpId,
        employeeCode: 'REV-104',
        employeeName: 'Rohan Sales',
        attendanceDate: '2026-12-08',
        originalStatus: null,
        requestedStatus: 'present',
        requestedCheckInAt: null,
        requestedCheckOutAt: null,
        reason: 'Forgot biometric punch at client site',
        status: 'pending',
        reviewRemarks: null,
        reviewedAt: null,
        createdAt: '2026-12-08T10:00:00.000Z',
      });
    vi.spyOn(attendanceRepository, 'findShiftById').mockResolvedValue({
      id: IDS.shiftId,
      code: 'GEN',
      name: 'General Shift',
      startTime: '09:30',
      endTime: '18:30',
      graceMinutes: 15,
      breakMinutes: 60,
      weeklyOffDays: [0],
      overtimeEnabled: false,
      overtimeRateMultiplier: '1.50',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    vi.spyOn(attendanceRepository, 'listHolidays').mockResolvedValue([
      {
        id: '90000000-0000-4000-8000-000000000001',
        name: 'Republic Day',
        holidayDate: '2026-01-26',
        departmentId: null,
        departmentName: null,
        holidayType: 'national',
        isOptional: false,
        description: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: '90000000-0000-4000-8000-000000000002',
        name: 'Engineering Offsite',
        holidayDate: '2026-12-20',
        departmentId: IDS.deptEng,
        departmentName: 'Engineering',
        holidayType: 'company',
        isOptional: false,
        description: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ]);
    vi.spyOn(attendanceRepository, 'listShiftChangeRequests').mockResolvedValue([]);

    // 1. Sales Manager (who lacks global attendance.read / holidays.read) can view OWN /me/records & /me/schedule
    const recRes = await request(app)
      .get(`/api/v1/attendance/me/records?employeeId=${IDS.empId}`)
      .set('Authorization', `Bearer ${TOKENS.salesMgr}`);
    expect(recRes.status).toBe(200);
    // Must ignore spoofed employeeId query param and force own salesEmpId!
    expect(listAttSpy).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: IDS.salesEmpId }),
      expect.objectContaining({ ownEmployeeId: IDS.salesEmpId }),
    );

    // 2. Self correction request binds own employeeId automatically
    const corrRes = await request(app)
      .post('/api/v1/attendance/me/correction-requests')
      .set('Authorization', `Bearer ${TOKENS.salesMgr}`)
      .send({
        attendanceDate: '2026-12-08',
        requestedStatus: 'present',
        reason: 'Forgot biometric punch at client site',
      });
    expect(corrRes.status).toBe(201);
    expect(createCorrSpy).toHaveBeenCalledWith(
      expect.objectContaining({ employeeId: IDS.salesEmpId }),
      IDS.salesUser,
    );

    // 3. Schedule filters holidays to global + own dept (excludes Engineering-only holiday for Sales)
    const schedRes = await request(app)
      .get('/api/v1/attendance/me/schedule')
      .set('Authorization', `Bearer ${TOKENS.salesMgr}`);
    expect(schedRes.status).toBe(200);
    expect(schedRes.body.data.shift.code).toBe('GEN');
    expect(schedRes.body.data.holidays).toHaveLength(1);
    expect(schedRes.body.data.holidays[0].name).toBe('Republic Day');
  });

  it('serves enriched /dashboard/my summary and authorizes legitimate leave_request media uploads', async () => {
    const app = createApp();

    vi.spyOn(dashboardRepository, 'getMobileHomeSummary').mockResolvedValue({
      _departmentId: IDS.deptEng,
      employee: {
        id: IDS.empId,
        employeeCode: 'REV-101',
        fullName: 'Aarav Employee',
        email: 'emp@revotek.in',
        phone: '+919876543210',
        status: 'active',
        departmentName: 'Engineering',
        designationName: 'Engineer',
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
        openCount: 0,
        inProgressCount: 0,
        overdueCount: 0,
        dueTodayCount: 0,
        completedThisMonthCount: 0,
        upcomingTasks: [],
      },
      amcSummary: {
        upcomingVisitsCount: 0,
        overdueVisitsCount: 0,
        upcomingVisits: [],
      },
      monthlyAttendance: {
        presentDays: 6,
        lateDays: 1,
        halfDays: 0,
        absentDays: 0,
        overtimeMinutes: 45,
      },
      leaveBalancesSummary: [
        {
          leaveTypeId: 'lt-1',
          leaveTypeCode: 'CL',
          leaveTypeName: 'Casual Leave',
          isPaid: true,
          remainingDays: 8,
        },
      ],
      upcomingHolidays: [
        {
          id: 'hol-1',
          name: 'Year-End Shutdown',
          holidayDate: '2026-12-31',
          holidayType: 'company',
          isOptional: false,
        },
      ],
      pendingRequestsCount: 2,
    });
    vi.spyOn(notificationsRepository, 'getUnreadCount').mockResolvedValue({
      unreadCount: 3,
      criticalUnreadCount: 0,
    });
    vi.spyOn(essRepository, 'listAnnouncements').mockResolvedValue({
      items: [],
      totalItems: 0,
      unreadCount: 1,
    });

    const dashRes = await request(app)
      .get('/api/v1/dashboard/my')
      .set('Authorization', `Bearer ${TOKENS.emp}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.monthlyAttendance.presentDays).toBe(6);
    expect(dashRes.body.data.leaveBalancesSummary[0].remainingDays).toBe(8);
    expect(dashRes.body.data.pendingRequestsCount).toBe(2);
    expect(dashRes.body.data.announcementsSummary.unreadCount).toBe(1);

    // Media leave_supporting_doc & employee_request real canAccessMediaEntity authorization (unmocked!)
    const mediaSigRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({
        category: 'leave_supporting_doc',
        relatedEntityType: 'leave_request',
        relatedEntityId: '00000000-0000-4000-8000-000000000000',
        filename: 'medical-note.pdf',
        mimeType: 'application/pdf',
        bytes: 45_000,
      });
    expect(mediaSigRes.status).toBe(200);
    expect(mediaSigRes.body.data.deliveryType).toBe('authenticated');

    const reqMediaRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', `Bearer ${TOKENS.emp}`)
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee_request',
        relatedEntityId: IDS.empId,
        filename: 'address-proof.pdf',
        mimeType: 'application/pdf',
        bytes: 60_000,
      });
    expect(reqMediaRes.status).toBe(200);

    // Cross-employee media signature attempt using another user's employeeId must be forbidden (403)
    const crossEmpMediaRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', `Bearer ${TOKENS.otherEmp}`)
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee',
        relatedEntityId: IDS.empId,
        filename: 'stolen.pdf',
        mimeType: 'application/pdf',
        bytes: 12_000,
      });
    expect(crossEmpMediaRes.status).toBe(403);

    // Cross-employee employee_request DB ownership check also rejects with 403
    vi.spyOn(dbModule, 'getDb').mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [{ employeeId: IDS.empId, userId: IDS.empUser }],
          }),
        }),
      }),
    } as never);
    const crossReqMediaRes = await request(app)
      .post('/api/v1/media/signature')
      .set('Authorization', `Bearer ${TOKENS.otherEmp}`)
      .send({
        category: 'employee_document',
        relatedEntityType: 'employee_request',
        relatedEntityId: IDS.reqId,
        filename: 'stolen-req.pdf',
        mimeType: 'application/pdf',
        bytes: 12_000,
      });
    expect(crossReqMediaRes.status).toBe(403);
  });
});
