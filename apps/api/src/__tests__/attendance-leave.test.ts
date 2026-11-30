import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import * as auditService from '../modules/audit/audit.service.js';
import { attendanceRepository } from '../modules/attendance/attendance.repository.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { hrRepository } from '../modules/hr/hr.repository.js';

describe('Attendance & Leave API', () => {
  const originalEnv = process.env;
  const empId = '44444444-4444-4444-8444-444444444444';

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

    const tokenHash = hashSessionToken('att-token');
    vi.spyOn(authRepository, 'findActiveSessionContext').mockImplementation(async (hash) => {
      if (hash !== tokenHash) return null;
      return {
        sessionId: '11111111-1111-4111-8111-111111111111',
        csrfToken: 'csrf-att',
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
          'attendance.read',
          'attendance.create',
          'attendance.update',
          'leave.read',
          'leave.create',
          'leave.approve',
        ],
      };
    });
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('prevents duplicate attendance check-in on the same date', async () => {
    vi.spyOn(hrRepository, 'findEmployeeById').mockResolvedValue({
      id: empId,
      employeeCode: 'EMP-0001',
      userId: null,
      fullName: 'Amit Sharma',
      email: 'amit@revotek.in',
      phone: '9876543210',
      alternatePhone: null,
      departmentId: '55555555-5555-4555-8555-555555555555',
      departmentName: 'Service',
      designationId: '66666666-6666-4666-8666-666666666666',
      designationName: 'Technician',
      reportingManagerId: null,
      employmentType: 'full_time',
      status: 'active',
      joiningDate: '2026-01-01',
      exitDate: null,
      dateOfBirth: null,
      gender: null,
      address: null,
      country: null,
      city: null,
      state: null,
      postalCode: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      profileMediaId: null,
      profilePhotoUrl: null,
      notes: null,
      createdAt: new Date().toISOString(),
    });
    vi.spyOn(attendanceRepository, 'findAttendanceByEmployeeAndDate').mockResolvedValue({
      id: '77777777-7777-4777-8777-777777777777',
      employeeId: empId,
      shiftId: null,
      attendanceDate: '2026-11-28',
      checkInAt: new Date('2026-11-28T09:00:00Z'),
      checkOutAt: null,
      workMinutes: null,
      status: 'present',
      correctionReason: null,
      correctedByUserId: null,
      notes: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const app = createApp();
    const res = await request(app)
      .post('/api/v1/attendance/records/check-in')
      .set('Authorization', 'Bearer att-token')
      .send({ employeeId: empId, attendanceDate: '2026-11-28' });

    expect(res.status).toBe(409);
  });

  it('rejects check-out earlier than check-in time', async () => {
    const recordId = '77777777-7777-4777-8777-777777777777';
    vi.spyOn(attendanceRepository, 'findAttendanceById').mockResolvedValue({
      id: recordId,
      employeeId: empId,
      shiftId: null,
      attendanceDate: '2026-11-28',
      checkInAt: new Date('2026-11-28T09:00:00Z'),
      checkOutAt: null,
      workMinutes: null,
      status: 'present',
      correctionReason: null,
      correctedByUserId: null,
      notes: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/attendance/records/${recordId}/check-out`)
      .set('Authorization', 'Bearer att-token')
      .send({ checkOutTime: '2026-11-28T08:00:00Z' });

    expect(res.status).toBe(400);
  });

  it('prevents double-reviewing an already approved leave request', async () => {
    const reqId = '88888888-8888-4888-8888-888888888888';
    vi.spyOn(attendanceRepository, 'findLeaveRequestById').mockResolvedValue({
      id: reqId,
      employeeId: empId,
      leaveTypeId: '99999999-9999-4999-8999-999999999999',
      startDate: '2026-12-01',
      endDate: '2026-12-02',
      totalDays: 2,
      reason: 'Family event',
      status: 'approved',
      reviewedByUserId: null,
      reviewedAt: new Date(),
      reviewRemarks: null,
      createdBy: null,
      updatedBy: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const app = createApp();
    const res = await request(app)
      .post(`/api/v1/attendance/leave-requests/${reqId}/review`)
      .set('Authorization', 'Bearer att-token')
      .send({ decision: 'rejected' });

    expect(res.status).toBe(409);
  });
});
