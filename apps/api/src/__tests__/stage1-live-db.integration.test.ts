import { and, eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../db/index.js';
import {
  accessRequestGrants,
  attendanceRecords,
  backupHistory,
  commercialDocuments,
  departments,
  dmsCategories,
  dmsDocuments,
  employeeLoans,
  employees,
  mediaAssets,
  payrollItems,
  payrollRuns,
  roles,
  salaryStructures,
  securityEvents,
  userInvitations,
  userRoles,
  users,
} from '../db/schema/index.js';
import { accessRequestsService } from '../modules/admin/access-requests.service.js';
import {
  createLiveContext,
  LIVE_TEST_ENABLED,
  type LiveActor,
  type LiveContext,
  type LiveResponse,
} from './helpers/live-db.js';

/**
 * Stage 1 audit fixes against a real database; see docs/BUGS_ISSUES_AND_TECHNICAL_DEBT.md for the codes.
 * Runs only with RUN_LIVE_DB_TESTS=true (setup: helpers/live-db.ts). Payroll runs cover every employee in
 * the database, so this suite must not share it with another suite at the same time.
 */
describe.runIf(LIVE_TEST_ENABLED)('Stage 1 fixes (live database)', () => {
  let ctx: LiveContext;
  let ceo: LiveActor;
  let sysAdmin: LiveActor;
  let accountant: LiveActor;
  let hrManager: LiveActor;
  let employee: LiveActor;
  const cloudinaryEnv = {
    CLOUDINARY_CLOUD_NAME: 'live-dummy-cloud',
    CLOUDINARY_API_KEY: '000000000000000',
    CLOUDINARY_API_SECRET: 'live-dummy-secret',
  };
  const originalCloudinaryEnv = Object.fromEntries(
    Object.keys(cloudinaryEnv).map((key) => [key, process.env[key]]),
  );

  async function ok(pending: Promise<LiveResponse>) {
    const res = await pending;
    expect(res.status, JSON.stringify(res.error)).toBeLessThan(300);
    return res.data;
  }

  const roleId = async (code: string) => {
    const [row] = await getDb().select({ id: roles.id }).from(roles).where(eq(roles.code, code));
    return row!.id;
  };

  const officeToday = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

  beforeAll(async () => {
    // Only used to sign URLs locally; nothing is sent to Cloudinary.
    Object.assign(process.env, cloudinaryEnv);
    ctx = await createLiveContext();
    ceo = await ctx.actor('ceo_super_admin');
    sysAdmin = await ctx.actor('system_admin');
    accountant = await ctx.actor('accountant');
    hrManager = await ctx.actor('hr_manager');
    employee = await ctx.actor('employee');
  }, 60_000);

  afterAll(async () => {
    await ctx?.close();
    for (const [key, value] of Object.entries(originalCloudinaryEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  describe('HR-02 payroll for joiners and leavers', () => {
    const usedMonths = new Set<string>();

    /** A month can be run only once, so each test takes an unused 31-day month in the past. */
    async function freeMonth() {
      const taken = new Set(
        (await getDb().select({ m: payrollRuns.payrollMonth }).from(payrollRuns)).map((r) => r.m),
      );
      for (let i = 0; i < 1200; i += 1) {
        const first = new Date(Date.UTC(2019, 11 - i, 1));
        const month = first.toISOString().slice(0, 7);
        const days = new Date(
          Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
        ).getUTCDate();
        if (days === 31 && !taken.has(month) && !usedMonths.has(month)) {
          usedMonths.add(month);
          return month;
        }
      }
      throw new Error('No free payroll month');
    }

    async function staff(overrides: Partial<typeof employees.$inferInsert> = {}) {
      const actor = await ctx.actor('employee', { joiningDate: '1900-01-01', ...overrides });
      await ok(
        accountant.call('post', '/payroll/structures', {
          employeeId: actor.employeeId,
          basicPay: 31000,
          hra: 0,
          allowances: 0,
          pfDeduction: 0,
          esiDeduction: 0,
          professionalTax: 0,
          effectiveFrom: '1900-01-01',
          isActive: true,
        }),
      );
      return actor.employeeId;
    }

    const dayAfter = (date: string, days: number) =>
      new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

    afterEach(async () => {
      await getDb().delete(payrollRuns).where(eq(payrollRuns.status, 'draft'));
      await getDb().update(salaryStructures).set({ isActive: false });
    });

    it('pays only the days between joining and exit', async () => {
      const month = await freeMonth();
      const previousDay = dayAfter(`${month}-01`, -1);
      const nextMonth = dayAfter(`${month}-31`, 1);
      const expected = new Map<string, number | null>([
        [await staff(), 31000],
        [await staff({ status: 'resigned', exitDate: previousDay }), null],
        [await staff({ status: 'resigned', exitDate: `${month}-10` }), 10000],
        [await staff({ joiningDate: `${month}-28` }), 4000],
        [await staff({ joiningDate: nextMonth }), null],
        [await staff({ status: 'terminated', exitDate: null }), null],
        [await staff({ status: 'resigned', exitDate: nextMonth }), 31000],
      ]);

      const preview = await ok(
        accountant.call('get', `/payroll/attendance-preview?payrollMonth=${month}`),
      );
      const previewIds = preview.items.map((i: { employeeId: string }) => i.employeeId);
      for (const [id, pay] of expected) expect(previewIds.includes(id)).toBe(pay !== null);

      await ok(ceo.call('post', '/payroll/attendance-approve-all', { payrollMonth: month }));
      const run = await ok(accountant.call('post', '/payroll/runs', { payrollMonth: month }));
      const items = await getDb()
        .select({ employeeId: payrollItems.employeeId, netPay: payrollItems.netPay })
        .from(payrollItems)
        .where(eq(payrollItems.payrollRunId, run.id));
      const paid = new Map(items.map((i) => [i.employeeId, Number(i.netPay)]));
      for (const [id, pay] of expected) expect(paid.get(id) ?? null).toBe(pay);
    });

    it('asks for a new approval when someone leaves after their full month was approved', async () => {
      const month = await freeMonth();
      const id = await staff();
      await ok(ceo.call('post', '/payroll/attendance-approve-all', { payrollMonth: month }));
      await getDb()
        .update(employees)
        .set({ status: 'resigned', exitDate: `${month}-10` })
        .where(eq(employees.id, id));

      const refused = await accountant.call('post', '/payroll/runs', { payrollMonth: month });
      expect(refused.status).toBe(400);

      await ok(ceo.call('post', '/payroll/attendance-approve-all', { payrollMonth: month }));
      const run = await ok(accountant.call('post', '/payroll/runs', { payrollMonth: month }));
      const [item] = await getDb()
        .select({ netPay: payrollItems.netPay })
        .from(payrollItems)
        .where(and(eq(payrollItems.payrollRunId, run.id), eq(payrollItems.employeeId, id)));
      expect(Number(item?.netPay)).toBe(10000);
    });
  });

  it('HR-01 starts an exit and records what the employee still owes', async () => {
    const leaver = await ctx.actor('employee');
    await getDb().insert(employeeLoans).values({
      loanNumber: ctx.code('LN'),
      employeeId: leaver.employeeId,
      disbursedDate: '2026-10-01',
      principalAmount: '5000',
      monthlyEmi: '1000',
      remainingBalance: '4000',
      reason: 'Live test',
    });
    const exit = await ok(
      hrManager.call('post', '/hr/exits', {
        employeeId: leaver.employeeId,
        resignationDate: '2026-11-01',
        lastWorkingDay: '2026-11-30',
        reason: 'Live test',
      }),
    );
    expect(Number(exit.outstandingAdvanceAmount)).toBe(4000);
  });

  describe('HR-04 own attendance', () => {
    const recordOf = async (employeeId: string) => {
      const [row] = await getDb()
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.employeeId, employeeId));
      return row;
    };
    const isNow = (date: Date | null) => Math.abs(Date.now() - (date?.getTime() ?? 0)) < 60_000;

    it('uses the server clock and refuses another day or work from home', async () => {
      const actor = await ctx.actor('employee');
      for (const body of [{ attendanceDate: '2026-11-02' }, { status: 'wfh' }]) {
        expect((await actor.call('post', '/attendance/me/check-in', body)).status).toBe(403);
      }
      expect(await recordOf(actor.employeeId)).toBeUndefined();

      await ok(
        actor.call('post', '/attendance/me/check-in', { checkInTime: '2026-11-02T03:30:00.000Z' }),
      );
      const checkedIn = await recordOf(actor.employeeId);
      expect(checkedIn!.attendanceDate).toBe(officeToday());
      expect(isNow(checkedIn!.checkInAt)).toBe(true);

      await ok(
        actor.call('post', '/attendance/me/check-out', { checkOutTime: '2099-01-01T00:00:00.000Z' }),
      );
      expect(isNow((await recordOf(actor.employeeId))!.checkOutAt)).toBe(true);
    });

    it('applies the same rule to the records route, but not to HR', async () => {
      const technician = await ctx.actor('technician');
      const body = { attendanceDate: '2026-11-02', checkInTime: '2026-11-02T03:30:00.000Z' };
      const own = await technician.call('post', '/attendance/records/check-in', {
        ...body,
        employeeId: technician.employeeId,
      });
      expect(own.status).toBe(403);

      const other = await ctx.actor('employee');
      await ok(
        hrManager.call('post', '/attendance/records/check-in', {
          ...body,
          employeeId: other.employeeId,
          status: 'wfh',
        }),
      );
      const row = await recordOf(other.employeeId);
      expect(row).toMatchObject({ attendanceDate: '2026-11-02', status: 'wfh' });
      expect(row!.checkInAt!.toISOString()).toBe('2026-11-02T03:30:00.000Z');
    });

    it('still closes a shift that began on an earlier day', async () => {
      const actor = await ctx.actor('employee');
      await getDb()
        .insert(attendanceRecords)
        .values({
          employeeId: actor.employeeId,
          attendanceDate: '2026-12-01',
          checkInAt: new Date(Date.now() - 8 * 3_600_000),
          status: 'present',
        });
      await ok(actor.call('post', '/attendance/me/check-out', {}));
      expect(isNow((await recordOf(actor.employeeId))!.checkOutAt)).toBe(true);
    });
  });

  describe('CD-01 files of DMS documents', () => {
    async function storedFile(ownerUserId: string) {
      const [media] = await getDb()
        .insert(mediaAssets)
        .values({
          publicId: `revotek-erp/company_document/general/${ctx.code('f')}`,
          deliveryType: 'authenticated',
          format: 'pdf',
          bytes: 1000,
          originalFilename: 'file.pdf',
          mimeType: 'application/pdf',
          category: 'company_document',
          ownerUserId,
          relatedEntityType: 'dms_upload',
          relatedEntityId: 'general',
        })
        .returning({ id: mediaAssets.id });
      return media!.id;
    }

    async function documentWith(mediaId: string, values: Partial<typeof dmsDocuments.$inferInsert>) {
      const [category] = await getDb()
        .insert(dmsCategories)
        .values({ code: ctx.code('K'), name: `Live ${ctx.code('K')}` })
        .returning({ id: dmsCategories.id });
      await getDb()
        .insert(dmsDocuments)
        .values({
          documentNumber: ctx.code('DOC'),
          title: 'Live document',
          categoryId: category!.id,
          documentType: 'Policy',
          currentMediaAssetId: mediaId,
          fileName: 'file.pdf',
          mimeType: 'application/pdf',
          fileExtension: 'pdf',
          fileSizeBytes: 1000,
          status: 'approved',
          uploadedByUserId: hrManager.userId,
          ...values,
        });
    }

    const open = async (actor: LiveActor, mediaId: string) =>
      (await actor.call('get', `/media/${mediaId}/signed-url`)).status;

    it('follow the access rules of the document', async () => {
      const confidential = await storedFile(hrManager.userId);
      await documentWith(confidential, { isConfidential: true });
      const others = await storedFile(hrManager.userId);
      await documentWith(others, { relatedModule: 'employee', employeeId: accountant.employeeId });
      const own = await storedFile(hrManager.userId);
      await documentWith(own, { relatedModule: 'employee', employeeId: employee.employeeId });

      expect(await open(employee, confidential)).toBe(403);
      expect(await open(employee, others)).toBe(403);
      expect(await open(employee, own)).toBe(200);
      expect(await open(hrManager, confidential)).toBe(200);
    });

    it('stay with the uploader until a document uses them', async () => {
      const file = await storedFile(hrManager.userId);
      expect(await open(employee, file)).toBe(403);
      expect(await open(hrManager, file)).toBe(200);
    });
  });

  it('CD-02 marks an invoice paid through a payment only', async () => {
    const { customerId } = await ctx.customerWithLift();
    const invoice = await ok(
      ceo.call('post', '/documents', {
        documentType: 'invoice',
        customerId,
        issueDate: '2026-12-10',
        subject: 'Live invoice',
        items: [{ description: 'Lift service', quantity: 1, unitPrice: 1000, taxRatePercent: 0 }],
      }),
    );
    const current = async () => {
      const [row] = await getDb()
        .select({ status: commercialDocuments.status, paid: commercialDocuments.paidAmount })
        .from(commercialDocuments)
        .where(eq(commercialDocuments.id, invoice.id));
      return { status: row!.status, paid: Number(row!.paid) };
    };

    await ok(ceo.call('post', `/documents/${invoice.id}/status`, { status: 'issued' }));
    for (const status of ['paid', 'partially_paid']) {
      const res = await ceo.call('post', `/documents/${invoice.id}/status`, { status });
      expect(res.status).toBe(409);
    }
    expect(await current()).toEqual({ status: 'issued', paid: 0 });

    const bank = await ok(
      accountant.call('post', '/finance/accounts', {
        code: ctx.code('A'),
        name: `Bank ${ctx.code('A')}`,
        groupType: 'assets',
        accountNature: 'bank',
      }),
    );
    await ok(
      accountant.call('post', '/finance/customer-payments', {
        customerId,
        invoiceDocumentId: invoice.id,
        depositAccountId: bank.id,
        paymentDate: '2026-12-11',
        amount: 1000,
        paymentMode: 'bank_transfer',
      }),
    );
    expect(await current()).toEqual({ status: 'paid', paid: 1000 });
  });

  it('SF-01 lets only stock managers post stock movements directly', async () => {
    const manager = await ctx.actor('inventory_manager');
    const category = await ok(
      manager.call('post', '/inventory/categories', { code: ctx.code('C'), name: ctx.code('Cat ') }),
    );
    const unit = await ok(
      manager.call('post', '/inventory/units', {
        code: ctx.code('U').slice(-12),
        name: ctx.code('Unit '),
      }),
    );
    const warehouse = await ok(
      manager.call('post', '/inventory/warehouses', { code: ctx.code('W'), name: ctx.code('WH ') }),
    );
    const item = await ok(
      manager.call('post', '/inventory/items', {
        name: ctx.code('Item '),
        categoryId: category.id,
        unitId: unit.id,
        reorderLevel: 0,
        unitCost: 100,
        openingStock: 0,
      }),
    );
    const post = async (actor: LiveActor, movementType: string) => {
      const res = await actor.call('post', '/inventory/movements', {
        itemId: item.id,
        warehouseId: warehouse.id,
        movementType,
        quantity: 5,
        reason: 'Live test movement',
      });
      return res.status;
    };

    for (const role of ['technician', 'service_manager']) {
      const actor = await ctx.actor(role);
      for (const type of ['stock_in', 'stock_out', 'adjustment']) {
        expect(await post(actor, type), `${role} ${type}`).toBe(403);
      }
    }
    expect(await post(manager, 'stock_in')).toBe(201);
    expect(await post(manager, 'stock_out')).toBe(201);
  });

  it('SF-02 brings every balance back to zero when a journal is reversed', async () => {
    const account = async (accountNature: string): Promise<string> => {
      const created = await ok(
        accountant.call('post', '/finance/accounts', {
          code: ctx.code('A'),
          name: ctx.code('Account '),
          groupType: 'assets',
          accountNature,
        }),
      );
      return created.id;
    };
    const cash = await account('cash');
    const bank = await account('bank');
    const closing = async (id: string) =>
      Number((await ok(accountant.call('get', `/finance/accounts/${id}/ledger`))).closingBalance);

    const journal = await ok(
      accountant.call('post', '/finance/transfers', {
        fromAccountId: cash,
        toAccountId: bank,
        transferDate: '2026-12-10',
        amount: 1000,
      }),
    );
    expect([await closing(bank), await closing(cash)]).toEqual([1000, -1000]);

    await ok(
      accountant.call('patch', `/finance/journals/${journal.id}/reverse`, { reason: 'Live reversal' }),
    );
    expect(Math.abs(await closing(bank))).toBe(0);
    expect(Math.abs(await closing(cash))).toBe(0);
    const accounts = await ok(accountant.call('get', '/finance/accounts?pageSize=500'));
    const listed = accounts.find((r: { id: string }) => r.id === bank);
    expect(Math.abs(Number(listed.currentBalance))).toBe(0);
  });

  describe('RN-01 domain reports', () => {
    it('are closed to staff without report access', async () => {
      const technician = await ctx.actor('technician');
      for (const actor of [employee, technician]) {
        for (const path of ['hr', 'hr?subType=exits', 'hr/pdf', 'attendance', 'tasks', 'inventory']) {
          expect((await actor.call('get', `/reports/${path}`)).status, path).toBe(403);
        }
      }
    });

    it('show managers their own team and HR everyone', async () => {
      const manager = await ctx.actor('department_manager');
      const member = await ctx.actor('employee', { reportingManagerId: manager.employeeId });
      const [otherDepartment] = await getDb()
        .insert(departments)
        .values({ code: ctx.code('D'), name: ctx.code('Dept ') })
        .returning({ id: departments.id });
      const outsider = await ctx.actor('employee', { departmentId: otherDepartment!.id });
      const codeOf = async (id: string) => {
        const [row] = await getDb()
          .select({ code: employees.employeeCode })
          .from(employees)
          .where(eq(employees.id, id));
        return row!.code;
      };
      const memberCode = await codeOf(member.employeeId);
      const outsiderCode = await codeOf(outsider.employeeId);
      const codes = async (actor: LiveActor): Promise<string[]> =>
        (await ok(actor.call('get', '/reports/hr'))).rows.map(
          (r: { employeeCode: string }) => r.employeeCode,
        );

      const managerSees = await codes(manager);
      expect(managerSees).toContain(memberCode);
      expect(managerSees).not.toContain(outsiderCode);
      expect(await codes(hrManager)).toEqual(expect.arrayContaining([memberCode, outsiderCode]));
    });
  });

  it('RN-02 hides exports of reports the reader may not open', async () => {
    const exported = await ok(
      hrManager.call('post', '/reports/REP-PAY-001/export', {
        exportFormat: 'csv',
        exportScope: 'full',
      }),
    );
    const visible = async (actor: LiveActor) =>
      (await ok(actor.call('get', '/reports/exports?pageSize=100'))).some(
        (r: { id: string }) => r.id === exported.id,
      );
    const download = async (actor: LiveActor) =>
      (await actor.call('get', `/reports/exports/${exported.id}/download`)).status;

    expect(await visible(sysAdmin)).toBe(false);
    const status = await sysAdmin.call('get', `/reports/exports/${exported.id}/status`);
    expect(status.status).toBe(403);
    expect(await download(sysAdmin)).toBe(403);
    expect(await visible(hrManager)).toBe(true);
    expect(await download(hrManager)).toBe(200);
    expect(await download(ceo)).toBe(200);
  });

  it('AD-01 does not call a logged backup verified', async () => {
    const created = await ok(ceo.call('post', '/admin/backups', { backupType: 'manual' }));
    expect(created).toMatchObject({ verifiedRecoverable: false, checksumSha256: null });

    // An entry written by the earlier version, with its made-up checksum.
    await getDb()
      .update(backupHistory)
      .set({ verifiedRecoverable: true, checksumSha256: 'a'.repeat(64) })
      .where(eq(backupHistory.id, created.id));
    const listed = async () =>
      (await ok(ceo.call('get', '/admin/backups'))).find((b: { id: string }) => b.id === created.id);
    expect(await listed()).toMatchObject({ verifiedRecoverable: false, checksumSha256: null });

    await ok(ceo.call('post', `/admin/backups/${created.id}/verify`, {}));
    expect((await listed()).verifiedRecoverable).toBe(true);
  });

  describe('AD-02 invited users', () => {
    const password = 'Invited!Pass99';
    async function invite() {
      const email = `${ctx.code('inv')}@revotek.local`.toLowerCase();
      const user = await ok(
        sysAdmin.call('post', '/users', {
          email,
          fullName: 'Invited Person',
          password,
          roleIds: [await roleId('employee')],
          sendInvitation: true,
          status: 'active',
          mustChangePassword: false,
        }),
      );
      return { id: user.id as string, email };
    }

    it('can sign in and must then change the password', async () => {
      const invited = await invite();
      const first = await ctx.login(invited.email, password);
      expect(first.status, JSON.stringify(first.error)).toBe(200);
      expect(first.data).toMatchObject({ status: 'active', mustChangePassword: true });
      const [row] = await getDb().select().from(users).where(eq(users.id, invited.id));
      expect(row!.status).toBe('active');
      const [invitation] = await getDb()
        .select()
        .from(userInvitations)
        .where(eq(userInvitations.userId, invited.id));
      expect(invitation!.status).toBe('accepted');
    });

    it('are refused when the invitation is revoked or expired', async () => {
      const revoked = await invite();
      await ok(sysAdmin.call('post', `/users/${revoked.id}/revoke-invite`, {}));
      expect((await ctx.login(revoked.email, password)).status).toBe(401);

      const expired = await invite();
      await getDb()
        .update(userInvitations)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(userInvitations.userId, expired.id));
      expect((await ctx.login(expired.email, password)).status).toBe(401);
    });
  });

  describe('AD-04 temporary roles', () => {
    const holds = async (userId: string, code: string) => {
      const rows = await getDb()
        .select({ code: roles.code })
        .from(userRoles)
        .innerJoin(roles, eq(roles.id, userRoles.roleId))
        .where(eq(userRoles.userId, userId));
      return rows.some((r) => r.code === code);
    };
    const requestRole = async (actor: LiveActor, code: string) =>
      actor.call('post', '/admin/access-requests', {
        requestType: 'role_change',
        targetModule: 'tasks',
        targetRoleId: await roleId(code),
        reason: 'Covering for a colleague',
        durationDays: 1,
      });
    const approve = (id: string) =>
      ceo.call('post', `/admin/access-requests/${id}/decide/admin`, { decision: 'approve' });
    const expire = async (accessRequestId: string) => {
      await getDb()
        .update(accessRequestGrants)
        .set({ expiresAt: new Date(Date.now() - 60_000) })
        .where(eq(accessRequestGrants.accessRequestId, accessRequestId));
      await accessRequestsService.expireTemporaryAccessGrants();
    };

    it('are removed at expiry, even after an administrator edits the user', async () => {
      const actor = await ctx.actor('employee');
      const request = await ok(requestRole(actor, 'technician'));
      await ok(approve(request.id));
      expect(await holds(actor.userId, 'technician')).toBe(true);
      await ok(
        ceo.call('patch', `/users/${actor.userId}`, {
          roleIds: [await roleId('employee'), await roleId('technician')],
        }),
      );
      await expire(request.id);
      expect(await holds(actor.userId, 'technician')).toBe(false);
      expect(await holds(actor.userId, 'employee')).toBe(true);
    });

    it('cannot be requested or granted when the role is already held', async () => {
      const technician = await ctx.actor('technician');
      expect((await requestRole(technician, 'technician')).status).toBe(409);

      const actor = await ctx.actor('employee');
      const request = await ok(requestRole(actor, 'technician'));
      await getDb()
        .insert(userRoles)
        .values({ userId: actor.userId, roleId: await roleId('technician') });
      expect((await approve(request.id)).status).toBe(409);
      expect(await holds(actor.userId, 'technician')).toBe(true);
    });

    it('never take away a permanent role through a grant made by the earlier version', async () => {
      const actor = await ctx.actor('employee');
      const request = await ok(requestRole(actor, 'technician'));
      const technicianRole = await roleId('technician');
      await getDb()
        .insert(userRoles)
        .values({
          userId: actor.userId,
          roleId: technicianRole,
          assignedAt: new Date(Date.now() - 86_400_000),
        });
      await getDb()
        .insert(accessRequestGrants)
        .values({
          accessRequestId: request.id,
          userId: actor.userId,
          grantedRoleId: technicianRole,
          isActive: true,
          expiresAt: new Date(Date.now() + 60_000),
        });
      await expire(request.id);
      expect(await holds(actor.userId, 'technician')).toBe(true);
    });
  });

  describe('AD-05 administrators and privileged accounts', () => {
    const create = async (roleCode: string) =>
      sysAdmin.call('post', '/users', {
        email: `${ctx.code('n')}@revotek.local`.toLowerCase(),
        fullName: 'New Person',
        password: 'Created!Pass99',
        roleIds: [await roleId(roleCode)],
        status: 'active',
        mustChangePassword: true,
      });
    const reset = (by: LiveActor, target: LiveActor) =>
      by.call('post', `/users/${target.userId}/reset-password`, {
        newPassword: 'Replaced!Pass99',
        mustChangePassword: true,
      });

    it('block taking over finance and HR through a reset or a role', async () => {
      const finance = await ctx.actor('finance_manager');
      expect((await reset(sysAdmin, finance)).status).toBe(403);
      expect((await ctx.login(finance.email, finance.password)).status).toBe(200);
      expect((await create('finance_manager')).status).toBe(403);
      expect((await create('hr_manager')).status).toBe(403);
      const target = await ctx.actor('employee');
      const promote = await sysAdmin.call('patch', `/users/${target.userId}`, {
        roleIds: [await roleId('accountant')],
      });
      expect(promote.status).toBe(403);

      const [events] = await getDb()
        .select({ count: sql<number>`count(*)::int` })
        .from(securityEvents)
        .where(
          and(
            eq(securityEvents.userId, sysAdmin.userId),
            eq(securityEvents.eventType, 'role_escalation_blocked'),
          ),
        );
      expect(events!.count).toBe(4);
    });

    it('still allow ordinary staff, and leave the CEO free', async () => {
      expect((await create('employee')).status).toBe(201);
      expect((await create('technician')).status).toBe(201);
      expect((await reset(sysAdmin, await ctx.actor('employee'))).status).toBe(200);
      const finance = await ctx.actor('finance_manager');
      // Other details of a privileged user stay editable.
      const edit = await sysAdmin.call('patch', `/users/${finance.userId}`, { phone: ctx.phone() });
      expect(edit.status).toBe(200);
      expect((await reset(ceo, finance)).status).toBe(200);
    });

    it('send an access request for a privileged role on to the CEO', async () => {
      const actor = await ctx.actor('employee');
      const request = await ok(
        actor.call('post', '/admin/access-requests', {
          requestType: 'role_change',
          targetModule: 'finance',
          targetRoleId: await roleId('finance_manager'),
          reason: 'Covering for a colleague',
          durationDays: 1,
        }),
      );
      const decided = await ok(
        sysAdmin.call('post', `/admin/access-requests/${request.id}/decide/admin`, {
          decision: 'approve',
        }),
      );
      expect(decided.status).toBe('pending_ceo');
    });
  });
});
