import { and, desc, eq, inArray, isNull, lte } from 'drizzle-orm';
import type {
  CreateReportScheduleInput,
  GlobalReportFilters,
  ReportScheduleFrequency,
  ReportScheduleItem,
  UpdateReportScheduleInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  reportDefinitions,
  reportExecutions,
  reportScheduleRecipients,
  reportSchedules,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { authRepository } from '../auth/auth.repository.js';
import { getReportBrandingContext } from './report-branding.helper.js';
import { reportExecutorService } from './report-executor.service.js';
import { renderReportArtifactBuffer } from './report-export.service.js';
import { reportLibraryRepository } from './report-library.repository.js';
import { isSuperAdminAuth } from './report-scope.guard.js';

let reportSchedulerRunning = false;

function getTimezoneOffsetMs(timezone: string, date: Date): number {
  if (timezone === 'Asia/Kolkata' || timezone === 'IST') {
    return 330 * 60_000;
  }
  try {
    const utcStr = date.toLocaleString('en-US', { timeZone: 'UTC' });
    const tzStr = date.toLocaleString('en-US', { timeZone: timezone });
    return new Date(tzStr).getTime() - new Date(utcStr).getTime();
  } catch {
    return 330 * 60_000;
  }
}

export function computeNextRunAt(
  params: {
    frequency: ReportScheduleFrequency;
    executionTime: string;
    dayOfWeek?: number | null;
    dayOfMonth?: number | null;
    intervalDays?: number | null;
    timezone: string;
  },
  fromDate = new Date(),
): Date {
  const [hhRaw, mmRaw] = params.executionTime.split(':');
  const hh = Number(hhRaw ?? 8);
  const mm = Number(mmRaw ?? 0);
  const tzOffsetMs = getTimezoneOffsetMs(params.timezone, fromDate);

  // Convert "now" into shifted local-wall-clock UTC Date
  const localNow = new Date(fromDate.getTime() + tzOffsetMs);
  const candidate = new Date(
    Date.UTC(
      localNow.getUTCFullYear(),
      localNow.getUTCMonth(),
      localNow.getUTCDate(),
      hh,
      mm,
      0,
      0,
    ),
  );

  if (params.frequency === 'daily') {
    if (candidate <= localNow) {
      candidate.setUTCDate(candidate.getUTCDate() + 1);
    }
  } else if (params.frequency === 'weekly') {
    const targetDay = params.dayOfWeek ?? 1;
    let diff = targetDay - candidate.getUTCDay();
    if (diff < 0 || (diff === 0 && candidate <= localNow)) {
      diff += 7;
    }
    candidate.setUTCDate(candidate.getUTCDate() + diff);
  } else if (params.frequency === 'monthly') {
    const dom = Math.min(28, Math.max(1, params.dayOfMonth ?? 1));
    candidate.setUTCDate(dom);
    if (candidate <= localNow) {
      candidate.setUTCMonth(candidate.getUTCMonth() + 1);
      candidate.setUTCDate(dom);
    }
  } else if (params.frequency === 'quarterly') {
    const dom = Math.min(28, Math.max(1, params.dayOfMonth ?? 1));
    const currentMonth = candidate.getUTCMonth();
    const qMonth = Math.floor(currentMonth / 3) * 3;
    candidate.setUTCMonth(qMonth);
    candidate.setUTCDate(dom);
    if (candidate <= localNow) {
      candidate.setUTCMonth(qMonth + 3);
      candidate.setUTCDate(dom);
    }
  } else if (params.frequency === 'yearly') {
    const dom = Math.min(28, Math.max(1, params.dayOfMonth ?? 1));
    candidate.setUTCMonth(0);
    candidate.setUTCDate(dom);
    if (candidate <= localNow) {
      candidate.setUTCFullYear(candidate.getUTCFullYear() + 1);
    }
  } else {
    const days = Math.max(1, params.intervalDays ?? 7);
    if (candidate <= localNow) {
      candidate.setUTCDate(candidate.getUTCDate() + days);
    }
  }

  return new Date(candidate.getTime() - tzOffsetMs);
}

async function buildOwnerAuthContext(ownerUserId: string): Promise<AuthContext | null> {
  const user = await authRepository.findUserById(ownerUserId);
  if (!user || user.status !== 'active') return null;
  const { roles, permissions } = await authRepository.getUserRolesAndPermissions(ownerUserId);

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    },
    roles,
    permissions,
    sessionId: `sched-owner-${user.id}`,
    csrfToken: 'sched',
    authScheme: 'bearer',
  };
}

async function mapSchedules(scheduleIds?: string[]): Promise<ReportScheduleItem[]> {
  const db = getDb();
  const conds = [isNull(reportSchedules.deletedAt)];
  if (scheduleIds && scheduleIds.length > 0) {
    conds.push(inArray(reportSchedules.id, scheduleIds));
  }

  const rows = await db
    .select({
      sched: reportSchedules,
      repCode: reportDefinitions.code,
      repName: reportDefinitions.name,
      ownerName: users.fullName,
    })
    .from(reportSchedules)
    .innerJoin(reportDefinitions, eq(reportSchedules.reportId, reportDefinitions.id))
    .leftJoin(users, eq(reportSchedules.ownerUserId, users.id))
    .where(and(...conds))
    .orderBy(desc(reportSchedules.createdAt));

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.sched.id);
  const recRows = await db
    .select({
      rec: reportScheduleRecipients,
      userName: users.fullName,
      userEmail: users.email,
    })
    .from(reportScheduleRecipients)
    .leftJoin(users, eq(reportScheduleRecipients.userId, users.id))
    .where(inArray(reportScheduleRecipients.scheduleId, ids));

  const recBySched = new Map<string, ReportScheduleItem['recipients']>();
  for (const r of recRows) {
    const list = recBySched.get(r.rec.scheduleId) ?? [];
    list.push({
      id: r.rec.id,
      recipientType: r.rec.recipientType as 'user' | 'external_email',
      userId: r.rec.userId,
      userName: r.userName ?? null,
      email: r.rec.email ?? r.userEmail ?? null,
    });
    recBySched.set(r.rec.scheduleId, list);
  }

  return rows.map((r) => ({
    id: r.sched.id,
    reportId: r.sched.reportId,
    reportCode: r.repCode,
    reportName: r.repName,
    name: r.sched.name,
    frequency: r.sched.frequency,
    executionTime: r.sched.executionTime,
    dayOfWeek: r.sched.dayOfWeek,
    dayOfMonth: r.sched.dayOfMonth,
    intervalDays: r.sched.intervalDays,
    timezone: r.sched.timezone,
    exportFormat: r.sched.exportFormat,
    savedFilters: (r.sched.savedFiltersJson ?? null) as GlobalReportFilters | null,
    isEnabled: r.sched.isEnabled,
    isPaused: r.sched.isPaused,
    nextRunAt: r.sched.nextRunAt ? r.sched.nextRunAt.toISOString() : null,
    lastRunAt: r.sched.lastRunAt ? r.sched.lastRunAt.toISOString() : null,
    lastStatus: r.sched.lastStatus,
    lastError: r.sched.lastError,
    ownerUserId: r.sched.ownerUserId,
    ownerName: r.ownerName ?? null,
    recipients: recBySched.get(r.sched.id) ?? [],
    createdAt: r.sched.createdAt.toISOString(),
  }));
}

async function validateRecipientsSecurity(
  recipients: CreateReportScheduleInput['recipients'],
  isConfidentialReport: boolean,
) {
  const hasExternal = recipients.some((r) => r.recipientType === 'external_email');
  if (!hasExternal) return;

  if (isConfidentialReport) {
    throw new ForbiddenError(
      'Confidential reports cannot be emailed to external email addresses.',
    );
  }

  const branding = await getReportBrandingContext();
  if (!branding.settings.allowExternalScheduleEmails) {
    throw new ForbiddenError(
      'External scheduled report emails are currently disabled in Report Settings.',
    );
  }
}

export const reportSchedulerService = {
  async listSchedules(auth: AuthContext): Promise<ReportScheduleItem[]> {
    const all = await mapSchedules();
    if (isSuperAdminAuth(auth)) return all;
    return all.filter((s) => s.ownerUserId === auth.user.id);
  },

  async createSchedule(
    input: CreateReportScheduleInput,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<ReportScheduleItem> {
    const report = await reportLibraryRepository.getReportByIdOrCode(input.reportId, auth);
    await validateRecipientsSecurity(input.recipients, report.isConfidential);

    for (const r of input.recipients) {
      if (r.recipientType === 'user' && !r.userId) {
        throw new BadRequestError('Internal user recipient must specify userId.');
      }
      if (r.recipientType === 'external_email' && !r.email) {
        throw new BadRequestError('External recipient must specify valid email address.');
      }
    }

    const db = getDb();
    const tz = input.timezone || 'Asia/Kolkata';
    const nextRunAt = computeNextRunAt({
      frequency: input.frequency,
      executionTime: input.executionTime,
      dayOfWeek: input.dayOfWeek,
      dayOfMonth: input.dayOfMonth,
      intervalDays: input.intervalDays,
      timezone: tz,
    });

    const [created] = await db
      .insert(reportSchedules)
      .values({
        reportId: report.id,
        name: input.name,
        frequency: input.frequency,
        executionTime: input.executionTime,
        dayOfWeek: input.dayOfWeek ?? null,
        dayOfMonth: input.dayOfMonth ?? null,
        intervalDays: input.intervalDays ?? null,
        timezone: tz,
        exportFormat: input.exportFormat,
        savedFiltersJson: input.savedFilters ?? null,
        isEnabled: input.isEnabled,
        isPaused: false,
        nextRunAt,
        ownerUserId: auth.user.id,
        createdBy: auth.user.id,
        updatedBy: auth.user.id,
      })
      .returning();

    const scheduleId = created!.id;

    await db.insert(reportScheduleRecipients).values(
      input.recipients.map((r) => ({
        scheduleId,
        recipientType: r.recipientType,
        userId: r.recipientType === 'user' ? r.userId! : null,
        email: r.recipientType === 'external_email' ? r.email!.toLowerCase() : null,
      })),
    );

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.schedule.create',
      entityType: 'report_schedule',
      entityId: scheduleId,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
      afterData: { reportCode: report.code, frequency: input.frequency, name: input.name },
    });

    const [item] = await mapSchedules([scheduleId]);
    return item!;
  },

  async updateSchedule(
    scheduleId: string,
    input: UpdateReportScheduleInput,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<ReportScheduleItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportSchedules)
      .where(and(eq(reportSchedules.id, scheduleId), isNull(reportSchedules.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Report schedule not found');
    if (!isSuperAdminAuth(auth) && existing.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Only the schedule owner or an admin can update this schedule.');
    }

    const report = await reportLibraryRepository.getReportByIdOrCode(
      input.reportId ?? existing.reportId,
      auth,
    );
    if (input.recipients) {
      await validateRecipientsSecurity(input.recipients, report.isConfidential);
    }

    const freq = input.frequency ?? existing.frequency;
    const execTime = input.executionTime ?? existing.executionTime;
    const tz = input.timezone ?? existing.timezone;
    const nextRunAt = computeNextRunAt({
      frequency: freq,
      executionTime: execTime,
      dayOfWeek: input.dayOfWeek !== undefined ? input.dayOfWeek : existing.dayOfWeek,
      dayOfMonth: input.dayOfMonth !== undefined ? input.dayOfMonth : existing.dayOfMonth,
      intervalDays: input.intervalDays !== undefined ? input.intervalDays : existing.intervalDays,
      timezone: tz,
    });

    await db
      .update(reportSchedules)
      .set({
        name: input.name ?? existing.name,
        frequency: freq,
        executionTime: execTime,
        dayOfWeek: input.dayOfWeek !== undefined ? input.dayOfWeek : existing.dayOfWeek,
        dayOfMonth: input.dayOfMonth !== undefined ? input.dayOfMonth : existing.dayOfMonth,
        intervalDays: input.intervalDays !== undefined ? input.intervalDays : existing.intervalDays,
        timezone: tz,
        exportFormat: input.exportFormat ?? existing.exportFormat,
        savedFiltersJson:
          input.savedFilters !== undefined ? input.savedFilters : existing.savedFiltersJson,
        isEnabled: input.isEnabled !== undefined ? input.isEnabled : existing.isEnabled,
        nextRunAt,
        updatedBy: auth.user.id,
      })
      .where(eq(reportSchedules.id, scheduleId));

    if (input.recipients) {
      await db
        .delete(reportScheduleRecipients)
        .where(eq(reportScheduleRecipients.scheduleId, scheduleId));
      await db.insert(reportScheduleRecipients).values(
        input.recipients.map((r) => ({
          scheduleId,
          recipientType: r.recipientType,
          userId: r.recipientType === 'user' ? r.userId! : null,
          email: r.recipientType === 'external_email' ? r.email!.toLowerCase() : null,
        })),
      );
    }

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.schedule.update',
      entityType: 'report_schedule',
      entityId: scheduleId,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
      afterData: { frequency: freq, executionTime: execTime },
    });

    const [item] = await mapSchedules([scheduleId]);
    return item!;
  },

  async setSchedulePaused(
    scheduleId: string,
    isPaused: boolean,
    auth: AuthContext,
  ): Promise<ReportScheduleItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportSchedules)
      .where(and(eq(reportSchedules.id, scheduleId), isNull(reportSchedules.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Report schedule not found');
    if (!isSuperAdminAuth(auth) && existing.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Access denied');
    }
    await db
      .update(reportSchedules)
      .set({ isPaused, updatedBy: auth.user.id })
      .where(eq(reportSchedules.id, scheduleId));

    const [item] = await mapSchedules([scheduleId]);
    return item!;
  },

  async deleteSchedule(
    scheduleId: string,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<{ deleted: true }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportSchedules)
      .where(and(eq(reportSchedules.id, scheduleId), isNull(reportSchedules.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Report schedule not found');
    if (!isSuperAdminAuth(auth) && existing.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Access denied');
    }

    await db
      .update(reportSchedules)
      .set({ deletedAt: new Date(), isEnabled: false, updatedBy: auth.user.id })
      .where(eq(reportSchedules.id, scheduleId));

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.schedule.delete',
      entityType: 'report_schedule',
      entityId: scheduleId,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
    });
    return { deleted: true };
  },

  async executeScheduleById(
    scheduleId: string,
    slotBucket?: string,
  ): Promise<{ deliveredTo: number; status: string }> {
    const db = getDb();
    const [sched] = await db
      .select()
      .from(reportSchedules)
      .where(and(eq(reportSchedules.id, scheduleId), isNull(reportSchedules.deletedAt)))
      .limit(1);
    if (!sched) throw new NotFoundError('Report schedule not found');

    const bucket = slotBucket ?? new Date().toISOString().slice(0, 16);
    const idempotencyKey = `sched:${sched.id}:${bucket}`;

    // Check duplicate-run idempotency
    const existingExec = await db
      .select({ id: reportExecutions.id })
      .from(reportExecutions)
      .where(eq(reportExecutions.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existingExec.length > 0) {
      return { deliveredTo: 0, status: 'duplicate_skipped' };
    }

    const ownerAuth = await buildOwnerAuthContext(sched.ownerUserId);
    if (!ownerAuth) {
      await db
        .update(reportSchedules)
        .set({
          lastRunAt: new Date(),
          lastStatus: 'failed',
          lastError: 'Schedule owner account is inactive or deleted.',
          isPaused: true,
        })
        .where(eq(reportSchedules.id, sched.id));
      return { deliveredTo: 0, status: 'owner_inactive' };
    }

    try {
      const savedFilters = (sched.savedFiltersJson ?? undefined) as GlobalReportFilters | undefined;
      const result = await reportExecutorService.executeReport(
        sched.reportId,
        { page: 1, pageSize: 200, sortOrder: 'desc', globalFilters: savedFilters },
        ownerAuth,
        {
          ipAddress: null,
          requestId: null,
          triggerType: 'scheduled',
          scheduleId: sched.id,
          idempotencyKey,
        },
        { skipPagination: true },
      );

      const branding = await getReportBrandingContext();
      const { buffer, mimeType } = await renderReportArtifactBuffer({
        result,
        format: sched.exportFormat,
        executedByName: ownerAuth.user.fullName,
        appliedFiltersText: `Scheduled Delivery (${sched.frequency})`,
      });

      const recRows = await db
        .select({
          rec: reportScheduleRecipients,
          email: users.email,
          status: users.status,
        })
        .from(reportScheduleRecipients)
        .leftJoin(users, eq(reportScheduleRecipients.userId, users.id))
        .where(
          and(
            eq(reportScheduleRecipients.scheduleId, sched.id),
            eq(reportScheduleRecipients.isActive, true),
          ),
        );

      const targetEmails: string[] = [];
      for (const r of recRows) {
        if (r.rec.recipientType === 'user' && r.email && r.status === 'active') {
          targetEmails.push(r.email);
        } else if (
          r.rec.recipientType === 'external_email' &&
          r.rec.email &&
          !result.report.isConfidential &&
          branding.settings.allowExternalScheduleEmails
        ) {
          targetEmails.push(r.rec.email);
        }
      }

      const uniqueEmails = Array.from(new Set(targetEmails));
      let delivered = 0;

      if (uniqueEmails.length > 0 && isSmtpConfigured()) {
        const fileName = `${result.report.code.toLowerCase()}_${new Date().toISOString().slice(0, 10)}.${sched.exportFormat}`;
        for (const to of uniqueEmails) {
          await sendMailMessage({
            to,
            subject: `[Revotek ERP Scheduled Report] ${result.report.name}`,
            text: `Attached is the scheduled report "${result.report.name}" (${result.report.code}) containing ${result.pagination.totalItems} matching records.`,
            html: `<p>Attached is the scheduled ERP report <strong>${result.report.name}</strong> (<code>${result.report.code}</code>).</p><p>Rows included: <strong>${result.pagination.totalItems}</strong></p>`,
            attachments: [{ filename: fileName, content: buffer, contentType: mimeType }],
          });
          delivered += 1;
        }
      }

      const nextRunAt = computeNextRunAt({
        frequency: sched.frequency,
        executionTime: sched.executionTime,
        dayOfWeek: sched.dayOfWeek,
        dayOfMonth: sched.dayOfMonth,
        intervalDays: sched.intervalDays,
        timezone: sched.timezone,
      });

      const finalStatus =
        uniqueEmails.length > 0 && !isSmtpConfigured() ? 'completed_smtp_skipped' : 'completed';

      await db
        .update(reportSchedules)
        .set({
          lastRunAt: new Date(),
          lastStatus: finalStatus,
          lastError: null,
          nextRunAt,
        })
        .where(eq(reportSchedules.id, sched.id));

      return { deliveredTo: delivered, status: finalStatus };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduled report failed';
      await db
        .update(reportSchedules)
        .set({
          lastRunAt: new Date(),
          lastStatus: 'failed',
          lastError: msg.slice(0, 1000),
          nextRunAt: computeNextRunAt({
            frequency: sched.frequency,
            executionTime: sched.executionTime,
            dayOfWeek: sched.dayOfWeek,
            dayOfMonth: sched.dayOfMonth,
            intervalDays: sched.intervalDays,
            timezone: sched.timezone,
          }),
        })
        .where(eq(reportSchedules.id, sched.id));
      throw err;
    }
  },

  async runScheduleNow(
    scheduleId: string,
    auth: AuthContext,
  ): Promise<{ deliveredTo: number; status: string }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportSchedules)
      .where(and(eq(reportSchedules.id, scheduleId), isNull(reportSchedules.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('Report schedule not found');
    if (!isSuperAdminAuth(auth) && existing.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Access denied');
    }
    return this.executeScheduleById(scheduleId, `manual:${Date.now()}`);
  },

  async runTick(): Promise<{ schedulesProcessed: number }> {
    if (reportSchedulerRunning) return { schedulesProcessed: 0 };
    reportSchedulerRunning = true;

    let schedulesProcessed = 0;
    try {
      const db = getDb();
      const now = new Date();
      const due = await db
        .select({ id: reportSchedules.id })
        .from(reportSchedules)
        .where(
          and(
            eq(reportSchedules.isEnabled, true),
            eq(reportSchedules.isPaused, false),
            isNull(reportSchedules.deletedAt),
            lte(reportSchedules.nextRunAt, now),
          ),
        )
        .limit(10);

      for (const s of due) {
        try {
          await this.executeScheduleById(s.id);
          schedulesProcessed += 1;
        } catch (err) {
          getLogger().warn({ err, scheduleId: s.id }, 'Scheduled report execution failed');
        }
      }
    } finally {
      reportSchedulerRunning = false;
    }

    return { schedulesProcessed };
  },
};
