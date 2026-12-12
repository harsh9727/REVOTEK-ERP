import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { createApp } from '../../app.js';
import { resetEnvCache } from '../../config/env.js';
import { closeDatabase, getDb } from '../../db/index.js';
import {
  customers,
  departments,
  designations,
  elevators,
  employees,
  roles,
  sites,
  userRoles,
  users,
} from '../../db/schema/index.js';
import { hashPassword } from '../../modules/auth/password.js';

/**
 * Shared harness for opt-in suites that run the real HTTP app against a real PostgreSQL database.
 *
 * Setup (never point this at a database holding real data):
 *   1. createdb revotek_erp_stabilization_test
 *   2. DATABASE_URL=<that database> pnpm --filter @revotek/api db:migrate && ... db:seed
 *   3. RUN_LIVE_DB_TESTS=true LIVE_DB_DATABASE_URL=<local server url> pnpm --filter @revotek/api test
 */
export const LIVE_TEST_ENABLED = process.env.RUN_LIVE_DB_TESTS === 'true';

const DEFAULT_DB_NAME = 'revotek_erp_stabilization_test';
const ALLOWED_DB_NAME = /^revotek_erp_[a-z0-9_]+_test$/;
const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const TEST_PASSWORD = 'Stabilize!Test99';

function resolveDatabaseUrl(dbName: string): string {
  let baseUrl = process.env.LIVE_DB_DATABASE_URL?.trim();
  if (!baseUrl) {
    const envPath = path.resolve(process.cwd(), '.env');
    baseUrl = fs.existsSync(envPath)
      ? dotenv.parse(fs.readFileSync(envPath, 'utf8')).DATABASE_URL
      : process.env.DATABASE_URL;
  }
  if (!baseUrl) throw new Error('Set LIVE_DB_DATABASE_URL to run live database suites.');
  const url = new URL(baseUrl);
  if (!ALLOWED_HOSTS.has(url.hostname)) {
    throw new Error(`Refusing non-local database host for live tests: ${url.hostname}`);
  }
  url.pathname = `/${dbName}`;
  return url.toString();
}

type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

// Response bodies are read field by field in the tests, so they stay untyped.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface LiveResponse<T = any> {
  status: number;
  data: T;
  error: { code?: string; message?: string; details?: unknown } | undefined;
  raw: request.Response;
}

export interface LiveActor {
  userId: string;
  employeeId: string;
  email: string;
  password: string;
  token: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  call: <T = any>(method: HttpMethod, url: string, body?: object) => Promise<LiveResponse<T>>;
}

export interface LiveContext {
  app: ReturnType<typeof createApp>;
  runTag: string;
  departmentId: string;
  designationId: string;
  /** Unique short upper-case code, safe for code columns. */
  code: (prefix: string) => string;
  phone: () => string;
  /** Creates an active user with the given seeded role plus a linked employee, and signs in over HTTP. */
  actor: (
    roleCode: string | string[],
    overrides?: Partial<typeof employees.$inferInsert>,
  ) => Promise<LiveActor>;
  login: (identifier: string, password: string) => Promise<LiveResponse>;
  customerWithLift: () => Promise<{ customerId: string; siteId: string; elevatorId: string }>;
  close: () => Promise<void>;
}

/** Call from beforeAll. Data is uniquely tagged, so suites do not need to delete what they create. */
export async function createLiveContext(): Promise<LiveContext> {
  const originalEnv = { ...process.env };
  const dbName = process.env.LIVE_DB_NAME?.trim() || DEFAULT_DB_NAME;
  if (!ALLOWED_DB_NAME.test(dbName)) {
    throw new Error(`Refusing database name '${dbName}': must look like revotek_erp_*_test.`);
  }

  await closeDatabase().catch(() => {});
  process.env = {
    ...originalEnv,
    NODE_ENV: 'test',
    PORT: '4000',
    CORS_ORIGIN: 'http://localhost:5173',
    DATABASE_URL: resolveDatabaseUrl(dbName),
    LOG_LEVEL: 'silent',
    SMTP_HOST: '',
  };
  resetEnvCache();

  const db = getDb();
  const check = await db.execute(sql`SELECT current_database() AS db_name`);
  if ((check.rows[0] as { db_name?: string } | undefined)?.db_name !== dbName) {
    throw new Error(`Safety abort: not connected to '${dbName}'.`);
  }

  const app = createApp();
  const runTag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
  let sequence = 0;
  const code = (prefix: string) => `${prefix}${runTag}${(sequence += 1).toString(36)}`.toUpperCase();
  const phone = () =>
    `9${String(Date.now()).slice(-6)}${String((sequence += 1) % 1000).padStart(3, '0')}`;

  const [department] = await db
    .insert(departments)
    .values({ code: code('D'), name: `Live Dept ${runTag}` })
    .returning({ id: departments.id });
  const [designation] = await db
    .insert(designations)
    .values({ code: code('G'), name: `Live Desig ${runTag}`, departmentId: department!.id, level: 2 })
    .returning({ id: designations.id });
  const passwordHash = await hashPassword(TEST_PASSWORD);

  const toLiveResponse = (res: request.Response): LiveResponse => ({
    status: res.status,
    data: res.body?.data,
    error: res.body?.error,
    raw: res,
  });

  const login: LiveContext['login'] = async (identifier, password) =>
    toLiveResponse(
      await request(app)
        .post('/api/v1/auth/login')
        .send({
          identifier,
          password,
          clientType: 'mobile_android',
          deviceId: `live-${identifier}`,
        }),
    );

  const actor: LiveContext['actor'] = async (roleCode, overrides = {}) => {
    const roleCodes = Array.isArray(roleCode) ? roleCode : [roleCode];
    const email = `${code('u')}@revotek.local`.toLowerCase();
    const fullName = `Live ${roleCodes[0]} ${sequence}`;
    const [user] = await db
      .insert(users)
      .values({ email, passwordHash, fullName, status: 'active', mustChangePassword: false })
      .returning({ id: users.id });
    for (const roleCodeItem of roleCodes) {
      const [role] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, roleCodeItem))
        .limit(1);
      if (!role) throw new Error(`Seeded role '${roleCodeItem}' is missing; run db:seed.`);
      await db.insert(userRoles).values({ userId: user!.id, roleId: role.id });
    }
    const [employee] = await db
      .insert(employees)
      .values({
        employeeCode: code('E'),
        userId: user!.id,
        fullName,
        email,
        phone: phone(),
        departmentId: department!.id,
        designationId: designation!.id,
        employmentType: 'full_time',
        status: 'active',
        joiningDate: '2026-01-01',
        ...overrides,
      })
      .returning({ id: employees.id });
    const session = await login(email, TEST_PASSWORD);
    const token = session.data?.session?.accessToken as string | undefined;
    if (!token) throw new Error(`Live login failed for ${roleCodes.join(',')}: ${session.status}`);

    const call: LiveActor['call'] = async (method, url, body) => {
      const pending = request(app)
        [method](`/api/v1${url}`)
        .set('Authorization', `Bearer ${token}`);
      return toLiveResponse(await (body === undefined ? pending : pending.send(body)));
    };
    return {
      userId: user!.id,
      employeeId: employee!.id,
      email,
      password: TEST_PASSWORD,
      token,
      call,
    };
  };

  const customerWithLift: LiveContext['customerWithLift'] = async () => {
    const [customer] = await db
      .insert(customers)
      .values({
        customerCode: code('C'),
        companyName: `Live Customer ${runTag} ${sequence}`,
        primaryPhone: phone(),
        city: 'Ahmedabad',
        state: 'Gujarat',
      })
      .returning({ id: customers.id });
    const [site] = await db
      .insert(sites)
      .values({
        siteCode: code('S'),
        customerId: customer!.id,
        siteName: `Live Site ${sequence}`,
        address: 'SG Highway',
        city: 'Ahmedabad',
      })
      .returning({ id: sites.id });
    const [elevator] = await db
      .insert(elevators)
      .values({
        elevatorCode: code('L'),
        siteId: site!.id,
        elevatorName: `Lift ${sequence}`,
        makeModel: 'Revotek MRL',
      })
      .returning({ id: elevators.id });
    return { customerId: customer!.id, siteId: site!.id, elevatorId: elevator!.id };
  };

  return {
    app,
    runTag,
    departmentId: department!.id,
    designationId: designation!.id,
    code,
    phone,
    actor,
    login,
    customerWithLift,
    close: async () => {
      await closeDatabase().catch(() => {});
      process.env = originalEnv;
      resetEnvCache();
    },
  };
}
