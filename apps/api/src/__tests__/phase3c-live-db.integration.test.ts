import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { closeDatabase, getDb } from '../db/index.js';
import {
  announcementReads,
  attendanceRecords,
  auditLogs,
  companyAnnouncements,
  departments,
  designations,
  employeeRequestComments,
  employeeRequests,
  employees,
  holidays,
  leaveTypes,
  loginEvents,
  mediaAssets,
  mobileIdempotencyKeys,
  roles,
  shifts,
  userRefreshTokens,
  userRoles,
  userSessions,
  users,
} from '../db/schema/index.js';
import { hashPassword } from '../modules/auth/password.js';

const LIVE_TEST_ENABLED = process.env.RUN_LIVE_DB_TESTS === 'true';
const LIVE_CLOUDINARY_ENABLED = process.env.RUN_CLOUDINARY_LIVE_TESTS === 'true';
const ISOLATED_DB_NAME = 'revotek_erp_phase2b1_test';

function resolveIsolatedDatabaseUrl(): string {
  const explicit = process.env.LIVE_DB_DATABASE_URL?.trim();
  let baseUrl = explicit;

  if (!baseUrl) {
    const envPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(envPath)) {
      const parsed = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
      baseUrl = parsed.DATABASE_URL;
    } else if (process.env.DATABASE_URL) {
      baseUrl = process.env.DATABASE_URL;
    }
  }

  if (!baseUrl) {
    throw new Error('Cannot resolve base PostgreSQL URL for live Phase 3C integration tests.');
  }

  const parsedUrl = new URL(baseUrl);
  const allowedHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
  if (!allowedHosts.has(parsedUrl.hostname)) {
    throw new Error(`Refusing non-local database host for live tests: ${parsedUrl.hostname}`);
  }
  parsedUrl.pathname = `/${ISOLATED_DB_NAME}`;
  return parsedUrl.toString();
}

describe.runIf(LIVE_TEST_ENABLED)(
  'Phase 3C — Live Express Server + PostgreSQL ESS Integration Suite',
  () => {
    const originalEnv = { ...process.env };
    const runTag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const emp1Email = `p3c.emp1.${runTag}@revotek.local`;
    const emp2Email = `p3c.emp2.${runTag}@revotek.local`;
    const hrEmail = `p3c.hr.${runTag}@revotek.local`;
    const password = 'Phase3C!LiveTest99';

    let server: http.Server;
    let baseUrl = '';
    let emp1UserId = '';
    let emp2UserId = '';
    let hrUserId = '';
    let emp1Id = '';
    let emp2Id = '';
    let deptId = '';
    let desigId = '';
    let shiftId = '';
    let holidayId = '';
    let leaveTypeId = '';
    const createdAnnouncementIds: string[] = [];
    const createdRequestIds: string[] = [];

    beforeAll(async () => {
      await closeDatabase().catch(() => {});

      const isolatedUrl = resolveIsolatedDatabaseUrl();
      process.env = {
        ...originalEnv,
        NODE_ENV: 'test',
        PORT: '4000',
        CORS_ORIGIN: 'http://localhost:5173',
        DATABASE_URL: isolatedUrl,
        LOG_LEVEL: 'silent',
        MOBILE_ACCESS_TOKEN_TTL_MINUTES: '120',
        MOBILE_REFRESH_TOKEN_TTL_DAYS: '30',
        CLOUDINARY_UPLOAD_FOLDER: 'revotek-erp-audit-tmp',
      };
      resetEnvCache();

      const db = getDb();
      const dbCheck = await db.execute(sql`SELECT current_database() AS db_name`);
      const actualDb = (dbCheck.rows[0] as { db_name?: string } | undefined)?.db_name;
      if (actualDb !== ISOLATED_DB_NAME) {
        throw new Error(`Safety abort: connected to '${actualDb ?? 'unknown'}' instead of '${ISOLATED_DB_NAME}'.`);
      }

      const [empRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, 'employee')).limit(1);
      const [hrRole] = await db.select({ id: roles.id }).from(roles).where(eq(roles.code, 'hr_manager')).limit(1);
      if (!empRole || !hrRole) {
        throw new Error('Required seeded roles (employee, hr_manager) not found in isolated DB.');
      }

      const pwHash = await hashPassword(password);
      const [u1] = await db
        .insert(users)
        .values({
          email: emp1Email,
          passwordHash: pwHash,
          fullName: `Phase 3C Emp1 ${runTag}`,
          phone: `+9198${String(Date.now()).slice(-8)}`,
          status: 'active',
        })
        .returning({ id: users.id });
      const [u2] = await db
        .insert(users)
        .values({
          email: emp2Email,
          passwordHash: pwHash,
          fullName: `Phase 3C Emp2 ${runTag}`,
          phone: `+9197${String(Date.now()).slice(-8)}`,
          status: 'active',
        })
        .returning({ id: users.id });
      const [uHr] = await db
        .insert(users)
        .values({
          email: hrEmail,
          passwordHash: pwHash,
          fullName: `Phase 3C HR ${runTag}`,
          phone: `+9196${String(Date.now()).slice(-8)}`,
          status: 'active',
        })
        .returning({ id: users.id });

      emp1UserId = u1!.id;
      emp2UserId = u2!.id;
      hrUserId = uHr!.id;

      await db.insert(userRoles).values([
        { userId: emp1UserId, roleId: empRole.id },
        { userId: emp2UserId, roleId: empRole.id },
        { userId: hrUserId, roleId: hrRole.id },
      ]);

      const [dept] = await db
        .insert(departments)
        .values({ code: `P3CD-${runTag}`.slice(0, 20), name: `Phase 3C Dept ${runTag}` })
        .returning({ id: departments.id });
      deptId = dept!.id;

      const [desig] = await db
        .insert(designations)
        .values({
          code: `P3CG-${runTag}`.slice(0, 20),
          name: `Phase 3C Eng ${runTag}`,
          departmentId: deptId,
          level: 1,
        })
        .returning({ id: designations.id });
      desigId = desig!.id;

      const [sh] = await db
        .insert(shifts)
        .values({
          code: `P3S${runTag.slice(0, 8)}`.toUpperCase(),
          name: `Day Shift ${runTag}`,
          startTime: '09:30',
          endTime: '18:30',
          graceMinutes: 15,
          breakMinutes: 60,
          weeklyOffDays: [0],
          isActive: true,
        })
        .returning({ id: shifts.id });
      shiftId = sh!.id;

      const [hol] = await db
        .insert(holidays)
        .values({
          name: `Live Test Holiday ${runTag}`,
          holidayDate: '2026-12-25',
          departmentId: deptId,
          holidayType: 'company',
          isOptional: false,
        })
        .returning({ id: holidays.id });
      holidayId = hol!.id;

      const [lt] = await db
        .insert(leaveTypes)
        .values({
          code: `LT${runTag.slice(0, 6)}`.toUpperCase(),
          name: `Casual Test ${runTag}`,
          annualQuotaDays: 12,
          isPaid: true,
          allowHalfDay: true,
          requiresDocument: false,
          isActive: true,
        })
        .returning({ id: leaveTypes.id });
      leaveTypeId = lt!.id;

      const [e1] = await db
        .insert(employees)
        .values({
          employeeCode: `P3C1-${runTag.slice(0, 8)}`.toUpperCase(),
          userId: emp1UserId,
          fullName: `Phase 3C Emp1 ${runTag}`,
          email: emp1Email,
          phone: '9876543210',
          departmentId: deptId,
          designationId: desigId,
          employmentType: 'permanent',
          status: 'active',
          joiningDate: '2025-01-15',
          assignedShiftId: shiftId,
        })
        .returning({ id: employees.id });
      const [e2] = await db
        .insert(employees)
        .values({
          employeeCode: `P3C2-${runTag.slice(0, 8)}`.toUpperCase(),
          userId: emp2UserId,
          fullName: `Phase 3C Emp2 ${runTag}`,
          email: emp2Email,
          phone: '9876543211',
          departmentId: deptId,
          designationId: desigId,
          employmentType: 'permanent',
          status: 'active',
          joiningDate: '2025-02-01',
        })
        .returning({ id: employees.id });

      emp1Id = e1!.id;
      emp2Id = e2!.id;

      const app = createApp();
      server = app.listen(0);
      await new Promise<void>((resolve) => {
        server.once('listening', () => resolve());
      });
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Failed to bind ephemeral HTTP server port.');
      }
      baseUrl = `http://127.0.0.1:${address.port}/api/v1`;
    });

    afterAll(async () => {
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }

      try {
        const db = getDb();
        const userIds = [emp1UserId, emp2UserId, hrUserId].filter(Boolean);
        const empIds = [emp1Id, emp2Id].filter(Boolean);

        if (createdRequestIds.length > 0) {
          await db.delete(employeeRequestComments).where(inArray(employeeRequestComments.requestId, createdRequestIds));
          await db.delete(employeeRequests).where(inArray(employeeRequests.id, createdRequestIds));
        }
        if (createdAnnouncementIds.length > 0) {
          await db.delete(announcementReads).where(inArray(announcementReads.announcementId, createdAnnouncementIds));
          await db.delete(companyAnnouncements).where(inArray(companyAnnouncements.id, createdAnnouncementIds));
        }
        if (empIds.length > 0) {
          await db.delete(attendanceRecords).where(inArray(attendanceRecords.employeeId, empIds));
          await db.delete(employees).where(inArray(employees.id, empIds));
        }
        if (userIds.length > 0) {
          await db.delete(mediaAssets).where(inArray(mediaAssets.ownerUserId, userIds));
        }
        if (leaveTypeId) await db.delete(leaveTypes).where(eq(leaveTypes.id, leaveTypeId));
        if (holidayId) await db.delete(holidays).where(eq(holidays.id, holidayId));
        if (shiftId) await db.delete(shifts).where(eq(shifts.id, shiftId));
        if (desigId) await db.delete(designations).where(eq(designations.id, desigId));
        if (deptId) await db.delete(departments).where(eq(departments.id, deptId));
        if (userIds.length > 0) {
          await db.delete(mobileIdempotencyKeys).where(inArray(mobileIdempotencyKeys.userId, userIds));
          await db.delete(userRefreshTokens).where(inArray(userRefreshTokens.userId, userIds));
          await db.delete(userSessions).where(inArray(userSessions.userId, userIds));
          await db.delete(loginEvents).where(inArray(loginEvents.userId, userIds));
          await db.delete(auditLogs).where(inArray(auditLogs.actorUserId, userIds));
          await db.delete(userRoles).where(inArray(userRoles.userId, userIds));
          await db.delete(users).where(inArray(users.id, userIds));
        }
      } finally {
        await closeDatabase().catch(() => {});
        process.env = originalEnv;
        resetEnvCache();
      }
    });

    it('executes full live end-to-end ESS flows over real HTTP -> Express -> PostgreSQL', async () => {
      async function apiFetch<T>(
        endpoint: string,
        init?: RequestInit & { token?: string },
      ): Promise<{ status: number; body: { success: boolean; data: T } }> {
        const headers = new Headers(init?.headers);
        if (init?.token) headers.set('Authorization', `Bearer ${init.token}`);
        if (init?.body && !headers.has('Content-Type')) {
          headers.set('Content-Type', 'application/json');
        }
        const res = await fetch(`${baseUrl}${endpoint}`, { ...init, headers });
        const json = (await res.json()) as { success: boolean; data: T };
        return { status: res.status, body: json };
      }

      // 1. Login Employee 1, Employee 2, and HR Manager
      const login1 = await apiFetch<{ session: { accessToken: string; refreshToken: string } }>(
        '/auth/login',
        {
          method: 'POST',
          headers: { 'X-Client-Type': 'mobile_android' },
          body: JSON.stringify({
            identifier: emp1Email,
            password,
            clientType: 'mobile_android',
            deviceId: `live-dev-1-${runTag}`,
          }),
        },
      );
      expect(login1.status).toBe(200);
      const token1 = login1.body.data.session.accessToken;

      const login2 = await apiFetch<{ session: { accessToken: string } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: emp2Email,
          password,
          clientType: 'mobile_android',
          deviceId: `live-dev-2-${runTag}`,
        }),
      });
      expect(login2.status).toBe(200);
      const token2 = login2.body.data.session.accessToken;

      const loginHr = await apiFetch<{ session: { accessToken: string } }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: hrEmail,
          password,
          clientType: 'mobile_android',
          deviceId: `live-dev-hr-${runTag}`,
        }),
      });
      expect(loginHr.status).toBe(200);
      const tokenHr = loginHr.body.data.session.accessToken;

      // 2. Load Employee Dashboard (live SQL against all ESS + attendance/holiday/announcement tables)
      const dash = await apiFetch<{
        employee: { id: string } | null;
        attendanceToday: { canCheckIn: boolean; canCheckOut: boolean };
        upcomingHolidays: Array<{ id: string }>;
        announcementsSummary: { unreadCount: number };
      }>('/dashboard/my', { token: token1 });
      expect(dash.status).toBe(200);
      expect(dash.body.data.employee?.id).toBe(emp1Id);
      expect(dash.body.data.attendanceToday.canCheckIn).toBe(true);
      expect(dash.body.data.upcomingHolidays.length).toBeGreaterThanOrEqual(1);

      // 3. Load & update self profile (allowlisted) + verify restricted field rejection
      const profileGet = await apiFetch<{ linked: boolean; employee: { id: string } }>('/hr/me', {
        token: token1,
      });
      expect(profileGet.status).toBe(200);
      expect(profileGet.body.data.linked).toBe(true);

      const profilePatchOk = await apiFetch<{ employee: { bloodGroup: string } }>('/hr/me', {
        method: 'PATCH',
        token: token1,
        body: JSON.stringify({ bloodGroup: 'B+' }),
      });
      expect(profilePatchOk.status).toBe(200);
      expect(profilePatchOk.body.data.employee.bloodGroup).toBe('B+');

      const profilePatchBlocked = await apiFetch('/hr/me', {
        method: 'PATCH',
        token: token1,
        body: JSON.stringify({ departmentId: deptId }),
      });
      expect(profilePatchBlocked.status).toBe(422);

      // 4 & 5. Attendance Check-In (Idempotent) + Records + Schedule + Check-Out
      const checkInKey = `live-ci-${runTag}`;
      const ci1 = await apiFetch<{ id: string; updatedAt: string }>('/attendance/me/check-in', {
        method: 'POST',
        token: token1,
        headers: { 'Idempotency-Key': checkInKey },
        body: JSON.stringify({ isFieldVisit: false, notes: 'Live integration check-in' }),
      });
      expect(ci1.status).toBe(201);

      // Replay with exact same Idempotency-Key returns same 201 cleanly without duplicate row
      const ciReplay = await apiFetch<{ id: string }>('/attendance/me/check-in', {
        method: 'POST',
        token: token1,
        headers: { 'Idempotency-Key': checkInKey },
        body: JSON.stringify({ isFieldVisit: false, notes: 'Live integration check-in' }),
      });
      expect(ciReplay.status).toBe(201);
      expect(ciReplay.body.data.id).toBe(ci1.body.data.id);

      // Duplicate check-in with new key rejects with 409 Conflict
      const ciDup = await apiFetch('/attendance/me/check-in', {
        method: 'POST',
        token: token1,
        body: JSON.stringify({ isFieldVisit: false }),
      });
      expect(ciDup.status).toBe(409);

      const attRecords = await apiFetch<Array<{ id: string }>>('/attendance/me/records', {
        token: token1,
      });
      expect(attRecords.status).toBe(200);
      expect(attRecords.body.data).toHaveLength(1);

      const sched = await apiFetch<{ shift: { id: string } | null; holidays: Array<{ id: string }> }>(
        '/attendance/me/schedule',
        { token: token1 },
      );
      expect(sched.status).toBe(200);
      expect(sched.body.data.shift?.id).toBe(shiftId);
      expect(sched.body.data.holidays.some((h) => h.id === holidayId)).toBe(true);

      const co = await apiFetch('/attendance/me/check-out', {
        method: 'POST',
        token: token1,
        headers: { 'Idempotency-Key': `live-co-${runTag}` },
        body: JSON.stringify({
          expectedUpdatedAt: ci1.body.data.updatedAt,
          notes: 'Live integration check-out',
        }),
      });
      expect(co.status).toBe(200);

      // 6. Leave types, balances & history
      const ltRes = await apiFetch('/attendance/leave-types', { token: token1 });
      const lbRes = await apiFetch('/attendance/leave-balances', { token: token1 });
      const lrRes = await apiFetch('/attendance/leave-requests', { token: token1 });
      expect(ltRes.status).toBe(200);
      expect(lbRes.status).toBe(200);
      expect(lrRes.status).toBe(200);

      // 7 & 8. Employee Request create, retrieve, comment, cancel + cross-employee 403
      const reqCreate = await apiFetch<{ id: string; status: string }>('/hr/requests', {
        method: 'POST',
        token: token1,
        body: JSON.stringify({
          category: 'salary_query',
          subject: 'Verify live overtime rule',
          description: 'Checking live PostgreSQL persistence.',
        }),
      });
      expect(reqCreate.status).toBe(201);
      const reqId = reqCreate.body.data.id;
      createdRequestIds.push(reqId);

      const reqList = await apiFetch<Array<{ id: string }>>('/hr/requests', { token: token1 });
      expect(reqList.status).toBe(200);
      expect(reqList.body.data.some((r) => r.id === reqId)).toBe(true);

      // Cross-employee read must reject 403!
      const reqCrossRead = await apiFetch(`/hr/requests/${reqId}`, { token: token2 });
      expect(reqCrossRead.status).toBe(403);

      const commentRes = await apiFetch(`/hr/requests/${reqId}/comment`, {
        method: 'POST',
        token: token1,
        body: JSON.stringify({ message: 'Follow-up attachment note.' }),
      });
      expect(commentRes.status).toBe(201);

      const reqCancel = await apiFetch<{ status: string }>(`/hr/requests/${reqId}/cancel`, {
        method: 'POST',
        token: token1,
      });
      expect(reqCancel.status).toBe(200);
      expect(reqCancel.body.data.status).toBe('cancelled');

      // 9 & 10. Announcements HR publish + Employee feed + Read receipt persistence
      const draftAnn = await apiFetch<{ id: string }>('/announcements', {
        method: 'POST',
        token: tokenHr,
        body: JSON.stringify({
          title: `Draft Notice ${runTag}`,
          body: 'Should stay invisible to employees.',
          publishNow: false,
        }),
      });
      expect(draftAnn.status).toBe(201);
      createdAnnouncementIds.push(draftAnn.body.data.id);

      const pubAnn = await apiFetch<{ id: string }>('/announcements', {
        method: 'POST',
        token: tokenHr,
        body: JSON.stringify({
          title: `Live Townhall ${runTag}`,
          body: 'Published live announcement check.',
          category: 'hr_notice',
          priority: 'important',
          isPinned: true,
          targetDepartmentId: deptId,
          publishNow: true,
        }),
      });
      expect(pubAnn.status).toBe(201);
      const pubAnnId = pubAnn.body.data.id;
      createdAnnouncementIds.push(pubAnnId);

      const feedBefore = await apiFetch<{
        items: Array<{ id: string; isRead: boolean }>;
        unreadCount: number;
      }>('/announcements', { token: token1 });
      expect(feedBefore.status).toBe(200);
      expect(feedBefore.body.data.items.some((a) => a.id === draftAnn.body.data.id)).toBe(false);
      expect(feedBefore.body.data.items.some((a) => a.id === pubAnnId && !a.isRead)).toBe(true);

      const markRead = await apiFetch<{ isRead: boolean }>(`/announcements/${pubAnnId}/read`, {
        method: 'POST',
        token: token1,
      });
      expect(markRead.status).toBe(200);
      expect(markRead.body.data.isRead).toBe(true);

      const feedAfter = await apiFetch<{ items: Array<{ id: string; isRead: boolean }> }>(
        '/announcements',
        { token: token1 },
      );
      expect(feedAfter.body.data.items.some((a) => a.id === pubAnnId && a.isRead)).toBe(true);

      // 11. Payslips & salary structure
      const slipsRes = await apiFetch('/payroll/payslips', { token: token1 });
      const structRes = await apiFetch('/payroll/my-structure', { token: token1 });
      expect(slipsRes.status).toBe(200);
      expect(structRes.status).toBe(200);

      // 12. HR & DMS Documents
      const hrDocsRes = await apiFetch('/hr/documents', { token: token1 });
      const dmsDocsRes = await apiFetch('/dms/documents', { token: token1 });
      expect(hrDocsRes.status).toBe(200);
      expect(dmsDocsRes.status).toBe(200);

      // 13. Logout revokes session cleanly against real PostgreSQL
      const logoutRes = await apiFetch('/auth/logout', { method: 'POST', token: token1 });
      expect(logoutRes.status).toBe(200);

      const postLogoutMe = await apiFetch('/auth/me', { token: token1 });
      expect(postLogoutMe.status).toBe(401);
    });

    it.runIf(LIVE_CLOUDINARY_ENABLED)(
      'verifies real Cloudinary signature -> CDN multipart upload -> asset registration -> signed retrieval -> remote destroy cleanup',
      async () => {
        const TINY_PNG_BASE64 =
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const pngBuffer = Buffer.from(TINY_PNG_BASE64, 'base64');

        const loginRes = await fetch(`${baseUrl}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Client-Type': 'mobile_android' },
          body: JSON.stringify({
            identifier: emp2Email,
            password,
            clientType: 'mobile_android',
            deviceId: `live-cloud-${runTag}`,
          }),
        });
        expect(loginRes.status).toBe(200);
        const loginJson = (await loginRes.json()) as { data: { session: { accessToken: string } } };
        const token = loginJson.data.session.accessToken;

        // 1. Request upload signature for authenticated leave_supporting_doc
        const sigRes = await fetch(`${baseUrl}/media/signature`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            category: 'leave_supporting_doc',
            relatedEntityType: 'leave_request',
            relatedEntityId: '00000000-0000-4000-8000-000000000000',
            filename: 'audit-probe.png',
            mimeType: 'image/png',
            bytes: pngBuffer.byteLength,
          }),
        });
        expect(sigRes.status).toBe(200);
        const sig = ((await sigRes.json()) as {
          data: {
            apiKey: string;
            timestamp: number;
            signature: string;
            folder: string;
            publicId: string;
            deliveryType: string;
            uploadUrl: string;
            allowedFormats?: string;
          };
        }).data;
        expect(sig.deliveryType).toBe('authenticated');

        // 2. Upload real binary payload using exact mobile client FormData field mapping
        const form = new FormData();
        form.append('api_key', sig.apiKey);
        form.append('timestamp', String(sig.timestamp));
        form.append('signature', sig.signature);
        form.append('folder', sig.folder);
        form.append(
          'public_id',
          sig.publicId.startsWith(`${sig.folder}/`)
            ? sig.publicId.slice(sig.folder.length + 1)
            : sig.publicId,
        );
        form.append('type', sig.deliveryType);
        if (sig.allowedFormats) {
          form.append('allowed_formats', sig.allowedFormats);
        }
        form.append('file', new Blob([pngBuffer], { type: 'image/png' }), 'audit-probe.png');

        const cloudRes = await fetch(sig.uploadUrl, { method: 'POST', body: form });
        expect(cloudRes.status).toBe(200);
        const cloudJson = (await cloudRes.json()) as {
          public_id: string;
          resource_type: 'image' | 'raw' | 'video';
          type: 'upload' | 'private' | 'authenticated';
          secure_url: string;
          format: string;
          width?: number;
          height?: number;
          bytes: number;
        };
        expect(cloudJson.bytes).toBeGreaterThan(0);

        let registeredId = '';
        try {
          // 3. Register uploaded asset in PostgreSQL
          const regRes = await fetch(`${baseUrl}/media`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              publicId: cloudJson.public_id,
              resourceType: cloudJson.resource_type,
              deliveryType: cloudJson.type,
              secureUrl: cloudJson.secure_url,
              format: cloudJson.format,
              width: cloudJson.width,
              height: cloudJson.height,
              bytes: cloudJson.bytes,
              originalFilename: 'audit-probe.png',
              mimeType: 'image/png',
              category: 'leave_supporting_doc',
              relatedEntityType: 'leave_request',
              relatedEntityId: '00000000-0000-4000-8000-000000000000',
            }),
          });
          expect(regRes.status).toBe(201);
          const regJson = (await regRes.json()) as { data: { id: string } };
          registeredId = regJson.data.id;

          // 4. Request short-lived signed download URL and verify real binary retrieval
          const dlUrlRes = await fetch(`${baseUrl}/media/${registeredId}/signed-url`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          expect(dlUrlRes.status).toBe(200);
          const dlJson = (await dlUrlRes.json()) as { data: { signedUrl: string } };
          expect(dlJson.data.signedUrl).toContain('cloudinary.com');

          const downloadedRes = await fetch(dlJson.data.signedUrl);
          expect(downloadedRes.status).toBe(200);
          const downloadedBytes = new Uint8Array(await downloadedRes.arrayBuffer());
          expect(downloadedBytes.byteLength).toBeGreaterThan(0);
          // Confirm PNG magic header (89 50 4E 47)
          expect(Array.from(downloadedBytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
        } finally {
          if (registeredId) {
            await fetch(`${baseUrl}/media/${registeredId}`, {
              method: 'DELETE',
              headers: { Authorization: `Bearer ${token}` },
            });
          }
          await fetch(`${baseUrl}/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      },
    );
  },
);
