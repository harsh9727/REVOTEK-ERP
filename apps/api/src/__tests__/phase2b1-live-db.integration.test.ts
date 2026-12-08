import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { closeDatabase, getDb } from '../db/index.js';
import {
  amcContracts,
  amcVisits,
  attendanceRecords,
  auditLogs,
  customers,
  departments,
  designations,
  elevators,
  elevatorServiceHistory,
  employees,
  loginEvents,
  mobileIdempotencyKeys,
  roles,
  sites,
  taskAssignments,
  taskProgressUpdates,
  tasks,
  taskSchedules,
  taskStatusHistory,
  userRefreshTokens,
  userRoles,
  userSessions,
  users,
} from '../db/schema/index.js';
import { adminSecurityService } from '../modules/admin/admin-security.service.js';
import { amcRepository } from '../modules/amc/amc.repository.js';
import { recordAuditEvent } from '../modules/audit/audit.service.js';
import { hashPassword, hashSessionToken } from '../modules/auth/password.js';
import { tasksFieldRepository } from '../modules/tasks/tasks-field.repository.js';

const LIVE_TEST_ENABLED = process.env.RUN_LIVE_DB_TESTS === 'true';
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
    throw new Error('Cannot resolve base PostgreSQL URL for isolated live DB integration suite.');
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
  'Phase 2B.1 — Live PostgreSQL Security, Concurrency & Integrity Integration Suite',
  () => {
    const originalEnv = { ...process.env };
    const runTag = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const userEmail = `p2b1.tech.${runTag}@revotek.local`;
    const initialPassword = 'Phase2B1!TestUser99';
    const changedPassword = 'Phase2B1!RotatedPass88';

    let app: ReturnType<typeof createApp>;
    let userId = '';
    let departmentId = '';
    let designationId = '';
    let employeeId = '';
    let customerId = '';
    let siteId = '';
    let elevatorId = '';
    let amcContractId = '';
    const createdVisitIds: string[] = [];
    const createdTaskIds: string[] = [];
    let techRoleId = '';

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
      };
      resetEnvCache();

      const db = getDb();
      const dbCheck = await db.execute(sql`SELECT current_database() AS db_name`);
      const actualDb = (dbCheck.rows[0] as { db_name?: string } | undefined)?.db_name;
      if (actualDb !== ISOLATED_DB_NAME) {
        throw new Error(
          `Safety abort: connected to '${actualDb ?? 'unknown'}' instead of '${ISOLATED_DB_NAME}'.`,
        );
      }

      app = createApp();

      // Lookup seeded technician role (preserved from 0000..0035 migrations)
      const [techRole] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, 'technician'))
        .limit(1);
      if (!techRole) {
        throw new Error("Seeded 'technician' role missing in isolated database.");
      }
      techRoleId = techRole.id;

      // Provision isolated test fixtures inside revotek_erp_phase2b1_test
      const pwHash = await hashPassword(initialPassword);
      const [u] = await db
        .insert(users)
        .values({
          email: userEmail,
          passwordHash: pwHash,
          fullName: `Phase 2B1 Live Tech ${runTag}`,
          phone: `+9199${String(Date.now()).slice(-8)}`,
          status: 'active',
          mustChangePassword: false,
        })
        .returning({ id: users.id });
      userId = u!.id;

      await db.insert(userRoles).values({
        userId,
        roleId: techRoleId,
      });

      const [dept] = await db
        .insert(departments)
        .values({
          code: `P2D-${runTag.slice(0, 12)}`.toUpperCase(),
          name: `Phase2B1 Field Dept ${runTag}`,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: departments.id });
      departmentId = dept!.id;

      const [desig] = await db
        .insert(designations)
        .values({
          code: `P2G-${runTag.slice(0, 12)}`.toUpperCase(),
          name: `Field Technician ${runTag}`,
          departmentId,
          level: 2,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: designations.id });
      designationId = desig!.id;

      const [emp] = await db
        .insert(employees)
        .values({
          employeeCode: `EMP-P2B1-${runTag.slice(0, 8)}`.toUpperCase(),
          userId,
          fullName: `Phase 2B1 Live Tech ${runTag}`,
          email: userEmail,
          phone: `+9198${String(Date.now()).slice(-8)}`,
          departmentId,
          designationId,
          employmentType: 'full_time',
          status: 'active',
          joiningDate: '2026-01-01',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: employees.id });
      employeeId = emp!.id;

      const [cust] = await db
        .insert(customers)
        .values({
          customerCode: `CUST-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          companyName: `Phase 2B1 Concurrency Tower ${runTag}`,
          primaryPhone: '9876543210',
          city: 'Ahmedabad',
          state: 'Gujarat',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: customers.id });
      customerId = cust!.id;

      const [site] = await db
        .insert(sites)
        .values({
          siteCode: `SITE-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          customerId,
          siteName: `Tower A ${runTag}`,
          address: 'SG Highway, Ahmedabad',
          city: 'Ahmedabad',
          latitude: '23.0225000',
          longitude: '72.5714000',
          geofenceRadiusMeters: 250,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: sites.id });
      siteId = site!.id;

      const [elev] = await db
        .insert(elevators)
        .values({
          elevatorCode: `ELV-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          siteId,
          elevatorName: `Lift-1 ${runTag}`,
          makeModel: 'Revotek MRL-1000',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: elevators.id });
      elevatorId = elev!.id;

      const [contract] = await db
        .insert(amcContracts)
        .values({
          contractNumber: `AMC-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          customerId,
          siteId,
          startDate: '2026-01-01',
          endDate: '2027-12-31',
          status: 'active',
          technicianEmployeeId: employeeId,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: amcContracts.id });
      amcContractId = contract!.id;
    }, 30_000);

    afterAll(async () => {
      try {
        const db = getDb();
        if (createdTaskIds.length > 0) {
          await db.delete(taskStatusHistory).where(inArray(taskStatusHistory.taskId, createdTaskIds));
          await db
            .delete(taskProgressUpdates)
            .where(inArray(taskProgressUpdates.taskId, createdTaskIds));
          await db.delete(taskAssignments).where(inArray(taskAssignments.taskId, createdTaskIds));
          await db.delete(taskSchedules).where(inArray(taskSchedules.taskId, createdTaskIds));
          await db.delete(tasks).where(inArray(tasks.id, createdTaskIds));
        }
        if (elevatorId) {
          await db
            .delete(elevatorServiceHistory)
            .where(eq(elevatorServiceHistory.elevatorId, elevatorId));
        }
        if (createdVisitIds.length > 0) {
          await db.delete(amcVisits).where(inArray(amcVisits.id, createdVisitIds));
        }
        if (amcContractId) {
          await db.delete(amcContracts).where(eq(amcContracts.id, amcContractId));
        }
        if (elevatorId) {
          await db.delete(elevators).where(eq(elevators.id, elevatorId));
        }
        if (siteId) {
          await db.delete(sites).where(eq(sites.id, siteId));
        }
        if (customerId) {
          await db.delete(customers).where(eq(customers.id, customerId));
        }
        if (employeeId) {
          await db.delete(attendanceRecords).where(eq(attendanceRecords.employeeId, employeeId));
          await db.delete(employees).where(eq(employees.id, employeeId));
        }
        if (designationId) {
          await db.delete(designations).where(eq(designations.id, designationId));
        }
        if (departmentId) {
          await db.delete(departments).where(eq(departments.id, departmentId));
        }
        if (userId) {
          await db.delete(mobileIdempotencyKeys).where(eq(mobileIdempotencyKeys.userId, userId));
          await db.delete(auditLogs).where(eq(auditLogs.actorUserId, userId));
          await db.delete(loginEvents).where(eq(loginEvents.userId, userId));
          await db.delete(userRefreshTokens).where(eq(userRefreshTokens.userId, userId));
          await db.delete(userSessions).where(eq(userSessions.userId, userId));
          await db.delete(userRoles).where(eq(userRoles.userId, userId));
          await db.delete(users).where(eq(users.id, userId));
        }
      } finally {
        await closeDatabase().catch(() => {});
        process.env = originalEnv;
        resetEnvCache();
      }
    }, 30_000);

    it('1 & 2. Mobile login persists user_refresh_tokens and sequential rotation tracks consumed/replaced rows in PostgreSQL', async () => {
      const db = getDb();

      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .set('User-Agent', 'RevotekEmployeeApp/1.0 (Android 15)')
        .send({
          identifier: userEmail,
          password: initialPassword,
          clientType: 'mobile_android',
          deviceId: `dev-seq-${runTag}`,
          deviceLabel: 'Pixel 9 Pro',
        });

      expect(loginRes.status).toBe(200);
      const sessionId1 = loginRes.body.data.session.id as string;
      const access1 = loginRes.body.data.session.accessToken as string;
      const refresh1 = loginRes.body.data.session.refreshToken as string;

      const [initialRtRow] = await db
        .select()
        .from(userRefreshTokens)
        .where(eq(userRefreshTokens.tokenHash, hashSessionToken(refresh1)))
        .limit(1);
      expect(initialRtRow).toBeDefined();
      expect(initialRtRow!.sessionId).toBe(sessionId1);
      expect(initialRtRow!.consumedAt).toBeNull();
      expect(initialRtRow!.revokedAt).toBeNull();

      // Rotate RT1 -> RT2
      const r2 = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: refresh1,
        deviceId: `dev-seq-${runTag}`,
      });
      expect(r2.status).toBe(200);
      const access2 = r2.body.data.session.accessToken as string;
      const refresh2 = r2.body.data.session.refreshToken as string;
      expect(access2).not.toBe(access1);
      expect(refresh2).not.toBe(refresh1);

      const [rt1After] = await db
        .select()
        .from(userRefreshTokens)
        .where(eq(userRefreshTokens.id, initialRtRow!.id))
        .limit(1);
      const [rt2Row] = await db
        .select()
        .from(userRefreshTokens)
        .where(eq(userRefreshTokens.tokenHash, hashSessionToken(refresh2)))
        .limit(1);

      expect(rt1After!.consumedAt).not.toBeNull();
      expect(rt1After!.replacedById).toBe(rt2Row!.id);
      expect(rt2Row!.consumedAt).toBeNull();

      // Old access token stops working while new access token succeeds
      const oldMe = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${access1}`);
      expect(oldMe.status).toBe(401);

      const newMe = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${access2}`);
      expect(newMe.status).toBe(200);
      expect(newMe.body.data.email).toBe(userEmail);
    });

    it('3. Simultaneous concurrent refresh requests with the same token allow only 1 winner and loser cannot overwrite session hash', async () => {
      const db = getDb();

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-race-${runTag}`,
      });
      expect(loginRes.status).toBe(200);
      const sessionId = loginRes.body.data.session.id as string;
      const sharedRefreshToken = loginRes.body.data.session.refreshToken as string;

      const [resA, resB] = await Promise.all([
        request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: sharedRefreshToken, deviceId: `dev-race-${runTag}` }),
        request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: sharedRefreshToken, deviceId: `dev-race-${runTag}` }),
      ]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 401]);

      const winnerRes = resA.status === 200 ? resA : resB;
      const winnerRefresh = winnerRes.body.data.session.refreshToken as string;

      const [sessionRow] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, sessionId))
        .limit(1);
      expect(sessionRow!.refreshTokenHash).toBe(hashSessionToken(winnerRefresh));
    });

    it('4. Reuse of previously rotated refresh token revokes compromised session family, invalidates newer token, writes audit log, and preserves unrelated devices', async () => {
      const db = getDb();

      const dev1Login = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-victim-${runTag}`,
      });
      const dev2Login = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_ios',
        deviceId: `dev-innocent-${runTag}`,
      });
      expect(dev1Login.status).toBe(200);
      expect(dev2Login.status).toBe(200);

      const victimSessionId = dev1Login.body.data.session.id as string;
      const victimRt1 = dev1Login.body.data.session.refreshToken as string;
      const innocentSessionId = dev2Login.body.data.session.id as string;
      const innocentRt1 = dev2Login.body.data.session.refreshToken as string;

      // Legitimate rotation RT1 -> RT2
      const rotateRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: victimRt1,
        deviceId: `dev-victim-${runTag}`,
      });
      expect(rotateRes.status).toBe(200);
      const victimRt2 = rotateRes.body.data.session.refreshToken as string;

      // Stolen/replayed old RT1 triggers reuse detection
      const reuseRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: victimRt1,
        deviceId: `dev-victim-${runTag}`,
      });
      expect(reuseRes.status).toBe(401);

      // Newer RT2 from compromised family is ALSO invalidated now
      const afterReuseRt2 = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: victimRt2,
        deviceId: `dev-victim-${runTag}`,
      });
      expect(afterReuseRt2.status).toBe(401);

      // Victim session family and refresh tokens are revoked in DB
      const [victimSession] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, victimSessionId))
        .limit(1);
      expect(victimSession!.revokedAt).not.toBeNull();
      expect(victimSession!.revokeReason).toBe('refresh_token_reuse_detected');

      const victimTokens = await db
        .select()
        .from(userRefreshTokens)
        .where(eq(userRefreshTokens.sessionId, victimSessionId));
      expect(victimTokens.length).toBeGreaterThanOrEqual(2);
      expect(victimTokens.every((t) => t.revokedAt !== null)).toBe(true);

      // Audit log captured auth.refresh_reuse_detected
      const [reuseAudit] = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, userId),
            eq(auditLogs.action, 'auth.refresh_reuse_detected'),
            eq(auditLogs.entityId, victimSessionId),
          ),
        )
        .orderBy(desc(auditLogs.createdAt))
        .limit(1);
      expect(reuseAudit).toBeDefined();

      // Unrelated device session remains active and refreshes cleanly
      const [innocentSession] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, innocentSessionId))
        .limit(1);
      expect(innocentSession!.revokedAt).toBeNull();

      const innocentRefresh = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: innocentRt1,
        deviceId: `dev-innocent-${runTag}`,
      });
      expect(innocentRefresh.status).toBe(200);
    });

    it('5. Cleanup job preserves sessions whose access expiresAt passed when refreshExpiresAt is still valid, while revoking truly expired refresh sessions', async () => {
      const db = getDb();

      const aliveLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-cleanup-alive-${runTag}`,
      });
      const deadLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-cleanup-dead-${runTag}`,
      });

      const aliveSessionId = aliveLogin.body.data.session.id as string;
      const aliveRefresh = aliveLogin.body.data.session.refreshToken as string;
      const deadSessionId = deadLogin.body.data.session.id as string;
      const deadRefresh = deadLogin.body.data.session.refreshToken as string;

      const pastDate = new Date(Date.now() - 2 * 3_600_000);
      const futureDate = new Date(Date.now() + 20 * 86_400_000);

      // Simulate access token expired 2h ago on alive mobile session (refresh still valid 20 days)
      await db
        .update(userSessions)
        .set({ expiresAt: pastDate, refreshExpiresAt: futureDate })
        .where(eq(userSessions.id, aliveSessionId));

      // Simulate truly expired refresh window on dead session
      await db
        .update(userSessions)
        .set({ expiresAt: pastDate, refreshExpiresAt: pastDate })
        .where(eq(userSessions.id, deadSessionId));

      await adminSecurityService.cleanupExpiredAuthRecords();

      const [aliveAfter] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, aliveSessionId))
        .limit(1);
      const [deadAfter] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, deadSessionId))
        .limit(1);

      expect(aliveAfter!.revokedAt).toBeNull();
      expect(deadAfter!.revokedAt).not.toBeNull();
      expect(deadAfter!.revokeReason).toBe('Expired automatically');

      const aliveRefreshRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: aliveRefresh,
        deviceId: `dev-cleanup-alive-${runTag}`,
      });
      expect(aliveRefreshRes.status).toBe(200);

      const deadRefreshRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: deadRefresh,
        deviceId: `dev-cleanup-dead-${runTag}`,
      });
      expect(deadRefreshRes.status).toBe(401);
    });

    it('6 & 7. Logout, session revocation, and password change invalidate refresh tokens in user_refresh_tokens', async () => {
      const db = getDb();

      // Test 6A: logout revokes session + refresh token
      const l1 = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-logout-${runTag}`,
      });
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${l1.body.data.session.accessToken}`);
      expect(logoutRes.status).toBe(200);

      const rtAfterLogout = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: l1.body.data.session.refreshToken,
      });
      expect(rtAfterLogout.status).toBe(401);

      // Test 6B: DELETE /auth/sessions/:sessionId revokes target session + its refresh token
      const l2 = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_android',
        deviceId: `dev-revoke-target-${runTag}`,
      });
      const l3 = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: initialPassword,
        clientType: 'mobile_ios',
        deviceId: `dev-revoke-actor-${runTag}`,
      });

      const delSessionRes = await request(app)
        .delete(`/api/v1/auth/sessions/${l2.body.data.session.id}`)
        .set('Authorization', `Bearer ${l3.body.data.session.accessToken}`);
      expect(delSessionRes.status).toBe(200);

      const rtAfterSessionDel = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: l2.body.data.session.refreshToken,
      });
      expect(rtAfterSessionDel.status).toBe(401);

      // Test 7: change-password revokes all sessions & refresh tokens for the user
      const changePwRes = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${l3.body.data.session.accessToken}`)
        .send({
          currentPassword: initialPassword,
          newPassword: changedPassword,
        });
      expect(changePwRes.status).toBe(200);

      const [l3SessionRow] = await db
        .select()
        .from(userSessions)
        .where(eq(userSessions.id, l3.body.data.session.id))
        .limit(1);
      expect(l3SessionRow!.revokedAt).not.toBeNull();

      const rtAfterPwChange = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: l3.body.data.session.refreshToken,
      });
      expect(rtAfterPwChange.status).toBe(401);

      // Login with new password succeeds
      const reLogin = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: changedPassword,
        clientType: 'mobile_android',
        deviceId: `dev-relogin-${runTag}`,
      });
      expect(reLogin.status).toBe(200);
    });

    it('8. Concurrent recurring/AMC task generation creates exactly 1 task per AMC visit via advisory lock and partial unique index', async () => {
      const db = getDb();
      const todayIso = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

      const [visit] = await db
        .insert(amcVisits)
        .values({
          visitNumber: `VIS-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          amcContractId,
          elevatorId,
          visitType: 'preventive_maintenance',
          scheduledDate: todayIso,
          assignedEmployeeId: employeeId,
          status: 'scheduled',
          remarks: `Concurrent generator test ${runTag}`,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: amcVisits.id });
      createdVisitIds.push(visit!.id);

      const [genA, genB] = await Promise.all([
        tasksFieldRepository.generateDueRecurringAndAmcTasks(userId),
        tasksFieldRepository.generateDueRecurringAndAmcTasks(userId),
      ]);

      const generatedTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.amcVisitId, visit!.id));

      for (const t of generatedTasks) {
        createdTaskIds.push(t.id);
      }

      expect(generatedTasks).toHaveLength(1);
      expect(genA.generatedCount + genB.generatedCount).toBeGreaterThanOrEqual(1);

      const [visitAfter] = await db
        .select()
        .from(amcVisits)
        .where(eq(amcVisits.id, visit!.id))
        .limit(1);
      expect(visitAfter!.linkedTaskId).toBe(generatedTasks[0]!.id);
    });

    it('9 & 13. Concurrent completeWork allows 1 success (200) and 1 conflict (409), writing single history/service rows and syncing amc_visits <-> tasks', async () => {
      const db = getDb();
      const todayIso = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

      const [visit] = await db
        .insert(amcVisits)
        .values({
          visitNumber: `VIS-C2-${runTag.slice(0, 10)}`.toUpperCase(),
          amcContractId,
          elevatorId,
          visitType: 'inspection',
          scheduledDate: todayIso,
          assignedEmployeeId: employeeId,
          status: 'in_progress',
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: amcVisits.id });
      createdVisitIds.push(visit!.id);

      const [task] = await db
        .insert(tasks)
        .values({
          taskNumber: `TSK-P2-${runTag.slice(0, 10)}`.toUpperCase(),
          title: `Concurrent Completion Lift Task ${runTag}`,
          taskCategory: 'field_service',
          taskType: 'amc_service',
          priority: 'high',
          status: 'in_progress',
          source: 'amc_schedule',
          customerId,
          siteId,
          elevatorId,
          amcContractId,
          amcVisitId: visit!.id,
          teamLeaderEmployeeId: employeeId,
          dueDate: todayIso,
          scheduledVisitDate: todayIso,
          createdBy: userId,
          updatedBy: userId,
        })
        .returning({ id: tasks.id });
      createdTaskIds.push(task!.id);

      await db.update(amcVisits).set({ linkedTaskId: task!.id }).where(eq(amcVisits.id, visit!.id));
      await db.insert(taskAssignments).values({
        taskId: task!.id,
        employeeId,
        role: 'lead',
        isPrimary: true,
        assignedBy: userId,
      });

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: changedPassword,
        clientType: 'mobile_android',
        deviceId: `dev-work-${runTag}`,
      });
      const accessToken = loginRes.body.data.session.accessToken as string;

      const payload = {
        workPerformed: 'Inspected drive ropes, cleaned door contacts, verified brake torque.',
        elevatorFinalCondition: 'Operational and safe',
        completionRemarks: 'Completed concurrently test',
        latitude: 23.0225,
        longitude: 72.5714,
      };

      const [res1, res2] = await Promise.all([
        request(app)
          .post(`/api/v1/tasks/${task!.id}/complete-work`)
          .set('Authorization', `Bearer ${accessToken}`)
          .set('User-Agent', 'RevotekEmployeeApp/1.0')
          .send(payload),
        request(app)
          .post(`/api/v1/tasks/${task!.id}/complete-work`)
          .set('Authorization', `Bearer ${accessToken}`)
          .set('User-Agent', 'RevotekEmployeeApp/1.0')
          .send(payload),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const historyRows = await db
        .select()
        .from(taskStatusHistory)
        .where(eq(taskStatusHistory.taskId, task!.id));
      expect(historyRows).toHaveLength(1);
      expect(historyRows[0]!.toStatus).toBe('completed');

      const svcHistoryRows = await db
        .select()
        .from(elevatorServiceHistory)
        .where(
          and(
            eq(elevatorServiceHistory.elevatorId, elevatorId),
            eq(elevatorServiceHistory.summary, payload.workPerformed),
          ),
        );
      expect(svcHistoryRows).toHaveLength(1);

      // Verify Task -> AMC Visit sync
      const [visitSynced] = await db
        .select()
        .from(amcVisits)
        .where(eq(amcVisits.id, visit!.id))
        .limit(1);
      expect(visitSynced!.status).toBe('completed');
      expect(visitSynced!.technicianSummary).toBe(payload.workPerformed);

      // Scenario 13: Verify AMC Visit ('verified') -> Task ('approved') reverse sync
      await amcRepository.updateVisit(
        visit!.id,
        { status: 'verified', verificationRemarks: 'Verified by QA in live DB test' },
        userId,
      );
      const [taskApproved] = await db
        .select({ status: tasks.status })
        .from(tasks)
        .where(eq(tasks.id, task!.id))
        .limit(1);
      expect(taskApproved!.status).toBe('approved');
    });

    it('10 & 11. Concurrent attendance check-in enforces unique daily attendance (201 + 409) and Idempotency-Key replays/mismatches + expires cleanly', async () => {
      const db = getDb();
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        identifier: userEmail,
        password: changedPassword,
        clientType: 'mobile_android',
        deviceId: `dev-att-${runTag}`,
      });
      const accessToken = loginRes.body.data.session.accessToken as string;

      // Clean any pre-existing today attendance for our isolated employee
      await db.delete(attendanceRecords).where(eq(attendanceRecords.employeeId, employeeId));

      // Scenario 11: Simultaneous parallel check-in WITHOUT idempotency key -> 1 wins (201), 1 conflicts (409) via SQLSTATE 23505
      const checkInPayload = {
        isFieldVisit: true,
        siteId,
        latitude: 23.0225,
        longitude: 72.5714,
        notes: `Parallel punch ${runTag}`,
      };
      const [c1, c2] = await Promise.all([
        request(app)
          .post('/api/v1/attendance/me/check-in')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(checkInPayload),
        request(app)
          .post('/api/v1/attendance/me/check-in')
          .set('Authorization', `Bearer ${accessToken}`)
          .send(checkInPayload),
      ]);
      const checkInStatuses = [c1.status, c2.status].sort((a, b) => a - b);
      expect(checkInStatuses).toEqual([201, 409]);

      const todayRows = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.employeeId, employeeId));
      expect(todayRows).toHaveLength(1);

      // Scenario 10: Idempotency-Key DB insert, replay, payload mismatch (409), and expired cleanup
      await db.delete(attendanceRecords).where(eq(attendanceRecords.employeeId, employeeId));

      const idemKey = `live-idem-${runTag}`;
      const firstIdem = await request(app)
        .post('/api/v1/attendance/me/check-in')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', idemKey)
        .send(checkInPayload);
      expect(firstIdem.status).toBe(201);

      const replayIdem = await request(app)
        .post('/api/v1/attendance/me/check-in')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', idemKey)
        .send(checkInPayload);
      expect(replayIdem.status).toBe(201);
      expect(replayIdem.headers['x-idempotent-replay']).toBe('true');

      const mismatchIdem = await request(app)
        .post('/api/v1/attendance/me/check-in')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Idempotency-Key', idemKey)
        .send({ ...checkInPayload, notes: 'Tampered replay body' });
      expect(mismatchIdem.status).toBe(409);

      // Expired idempotency key cleanup check
      await db.insert(mobileIdempotencyKeys).values({
        idempotencyKey: `expired-idem-${runTag}`,
        userId,
        method: 'POST',
        path: '/api/v1/attendance/me/check-in',
        requestHash: 'b'.repeat(64),
        status: 'completed',
        responseStatus: 201,
        responseBody: { ok: true },
        expiresAt: new Date(Date.now() - 60_000),
      });

      await adminSecurityService.cleanupExpiredAuthRecords();

      const remainingKeys = await db
        .select()
        .from(mobileIdempotencyKeys)
        .where(eq(mobileIdempotencyKeys.userId, userId));
      expect(remainingKeys.some((k) => k.idempotencyKey === `expired-idem-${runTag}`)).toBe(false);
      expect(remainingKeys.some((k) => k.idempotencyKey === idemKey)).toBe(true);
    });

    it('12. Audit logs persist non-null user_agent and module against live PostgreSQL', async () => {
      const db = getDb();

      await recordAuditEvent({
        actorUserId: userId,
        module: 'mobile_security',
        action: `p2b1.audit_check.${runTag}`,
        entityType: 'session',
        entityId: userId,
        userAgent: 'RevotekEmployeeApp/1.0 (iOS 18.1)',
        ipAddress: '127.0.0.1',
        requestId: `req-${runTag}`,
      });

      const [logRow] = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.actorUserId, userId),
            eq(auditLogs.action, `p2b1.audit_check.${runTag}`),
          ),
        )
        .limit(1);

      expect(logRow).toBeDefined();
      expect(logRow!.module).toBe('mobile_security');
      expect(logRow!.userAgent).toBe('RevotekEmployeeApp/1.0 (iOS 18.1)');
    });
  },
);
