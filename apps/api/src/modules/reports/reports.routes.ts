import { Router } from 'express';
import { z } from 'zod';
import {
  createCustomReportSchema,
  createReportScheduleSchema,
  customReportDefinitionSchema,
  listReportLibraryQuerySchema,
  REPORT_DOMAINS,
  reportExecuteInputSchema,
  reportExportRequestSchema,
  reportShareInputSchema,
  saveReportFilterSchema,
  updateCustomReportSchema,
  updateReportScheduleSchema,
  updateReportSettingsSchema,
  type ReportDomain,
} from '@revotek/shared';
import { requireAnyPermission, requireAuth } from '../../middleware/auth.js';
import { ForbiddenError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { sanitizeDownloadFilename } from '../../shared/utils/csv.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext, type AuthContext } from '../auth/auth.context.js';
import { resolveDmsAccessScope } from '../dms/dms.scope.js';
import { getScopedEmployeeIds, resolveHrAccessScope } from '../hr/hr.scope.js';
import { resolveTaskAccessScope } from '../tasks/tasks.scope.js';
import { listAllowedBuilderSources } from './custom-builder.compiler.js';
import { reportExecutorService } from './report-executor.service.js';
import { reportExportService } from './report-export.service.js';
import { reportLibraryRepository } from './report-library.repository.js';
import { reportSchedulerService } from './report-scheduler.service.js';
import { isSuperAdminAuth } from './report-scope.guard.js';
import { reportSettingsService } from './report-settings.service.js';
import { reportShareService } from './report-share.service.js';
import { renderReportPdf } from './report-pdf.js';
import { reportsRepository } from './reports.repository.js';

const domainParamsSchema = z.object({
  domain: z.enum(REPORT_DOMAINS),
});

/** Module permission behind each domain, matching the report library catalog. */
const DOMAIN_MODULE_PERMISSION: Record<
  Exclude<ReportDomain, 'payroll' | 'finance' | 'hr' | 'attendance'>,
  string[]
> = {
  tasks: ['tasks.read'],
  crm: ['leads.read'],
  customers: ['customers.read'],
  documents: ['dms.read'],
  sales: ['documents.read'],
  amc: ['amc.read'],
  inventory: ['inventory.read'],
  purchases: ['purchases.read'],
};

/** HR report variants that hold data of another module. */
const HR_SUBTYPE_PERMISSION: Record<string, string> = {
  recruitment: 'recruitment.read',
  exits: 'exit.read',
  training: 'training.read',
  assets: 'hr_assets.read',
  onboarding: 'onboarding.read',
  leave_balances: 'leave.read',
};

function assertReportPermission(auth: AuthContext, domain: ReportDomain, subType?: string): void {
  if (isSuperAdminAuth(auth)) return;
  const permSet = new Set(auth.permissions);
  if (domain === 'payroll') {
    const hasExportPerm =
      permSet.has('payroll.export') ||
      permSet.has('reports.export.pdf') ||
      permSet.has('reports.export.excel') ||
      permSet.has('reports.export.csv');
    if (!permSet.has('payroll.read') || !hasExportPerm) {
      throw new ForbiddenError('Missing payroll.read or payroll export permission');
    }
    return;
  }
  if (domain === 'finance') {
    if (!permSet.has('finance.read') || !permSet.has('finance.export')) {
      throw new ForbiddenError('Missing finance.read or finance.export permission');
    }
    return;
  }
  if (!permSet.has('reports.read') && !permSet.has('reports.module.view')) {
    throw new ForbiddenError('Missing reports.read or reports.module.view permission');
  }
  if (domain === 'hr') {
    if (!permSet.has('employees.read')) {
      throw new ForbiddenError('Missing employees.read permission for HR reports');
    }
    const subTypePermission = subType ? HR_SUBTYPE_PERMISSION[subType] : undefined;
    if (subTypePermission && !permSet.has(subTypePermission)) {
      throw new ForbiddenError(`Missing ${subTypePermission} permission`);
    }
    return;
  }
  if (domain === 'attendance') {
    if (!permSet.has('attendance.read') && !permSet.has('leave.read')) {
      throw new ForbiddenError('Missing attendance.read or leave.read permission');
    }
    return;
  }
  const missing = DOMAIN_MODULE_PERMISSION[domain].find((code) => !permSet.has(code));
  if (missing) {
    throw new ForbiddenError(`Missing ${missing} permission`);
  }
}

async function generateScopedReport(auth: AuthContext, domain: ReportDomain, subType?: string) {
  assertReportPermission(auth, domain, subType);
  if (domain === 'hr' || domain === 'attendance') {
    const scope = await resolveHrAccessScope(auth);
    return reportsRepository.generate(domain, subType, { employeeIds: getScopedEmployeeIds(scope) });
  }
  if (domain === 'tasks') {
    const scope = await resolveTaskAccessScope(auth);
    // This report lists every task, so it is only for people who may open every task.
    if (!scope.isFullTaskAdmin && !scope.permissions.has('tasks.materials.approve')) {
      throw new ForbiddenError('You do not have permission to view all tasks');
    }
  }
  if (domain === 'documents') {
    const scope = await resolveDmsAccessScope(auth);
    return reportsRepository.generate(domain, subType, {
      includeConfidentialDocuments: scope.isFullDmsAdmin,
    });
  }
  return reportsRepository.generate(domain, subType);
}

export function createReportsRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Phase 1 — Report Management Dashboard & Centralized Report Library
  router.get(
    '/dashboard',
    requireAnyPermission(['reports.dashboard.view', 'reports.read', 'dashboard.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportLibraryRepository.getDashboardSummary(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/categories',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportLibraryRepository.getCategoriesSummary(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/library',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const query = listReportLibraryQuerySchema.parse(req.query);
        const result = await reportLibraryRepository.listLibrary(query, auth);
        sendSuccess(req, res, result.items, 200, result.pagination);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/library/:idOrCode',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const idOrCode = z.string().trim().min(1).max(100).parse(req.params.idOrCode);
        sendSuccess(req, res, await reportLibraryRepository.getReportByIdOrCode(idOrCode, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/library/:id/favorite',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await reportLibraryRepository.toggleFavorite(id, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 4 — No-Code Custom Report Builder CRUD & Live Preview
  router.get(
    '/builder/sources',
    requireAnyPermission(['reports.custom.create', 'reports.list.view', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, listAllowedBuilderSources(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/builder/preview',
    requireAnyPermission(['reports.custom.create', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const body = z
          .object({
            definition: customReportDefinitionSchema,
            executeInput: reportExecuteInputSchema.optional(),
          })
          .parse(req.body);
        const execInput = body.executeInput ?? { page: 1, pageSize: 25, sortOrder: 'desc' as const };
        const result = await reportExecutorService.previewCustomReport(body.definition, execInput, auth);
        sendSuccess(req, res, result, 200, result.pagination);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/library',
    requireAnyPermission(['reports.custom.create', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = createCustomReportSchema.parse(req.body);
        const created = await reportLibraryRepository.createCustomReport(input, auth);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.custom.create',
          entityType: 'report_definition',
          entityId: created.id,
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
          afterData: { code: created.code, name: created.name, dataSourceKey: created.dataSourceKey },
        });
        sendSuccess(req, res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/library/:id',
    requireAnyPermission(['reports.custom.edit', 'reports.custom.create', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const input = updateCustomReportSchema.parse(req.body);
        const updated = await reportLibraryRepository.updateCustomReport(id, input, auth);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.custom.edit',
          entityType: 'report_definition',
          entityId: updated.id,
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
          afterData: { code: updated.code, name: updated.name },
        });
        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/library/:id/duplicate',
    requireAnyPermission(['reports.custom.create', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const copied = await reportLibraryRepository.duplicateCustomReport(id, auth);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.custom.duplicate',
          entityType: 'report_definition',
          entityId: copied.id,
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
          afterData: { sourceReportId: id, newCode: copied.code },
        });
        sendSuccess(req, res, copied, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/library/:id/archive',
    requireAnyPermission(['reports.custom.archive', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const archived = await reportLibraryRepository.archiveCustomReport(id, auth);
        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.custom.archive',
          entityType: 'report_definition',
          entityId: id,
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, archived);
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 2 — Report Filter Options, Saved Filters & Dynamic Execution
  router.get(
    '/filter-options',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportExecutorService.getFilterOptions(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/saved-filters',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId =
          typeof req.query.reportId === 'string' && req.query.reportId.trim()
            ? z.string().uuid().parse(req.query.reportId)
            : undefined;
        sendSuccess(req, res, await reportExecutorService.listSavedFilters(auth.user.id, reportId));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/saved-filters',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = saveReportFilterSchema.parse(req.body);
        sendSuccess(req, res, await reportExecutorService.saveFilter(auth.user.id, input), 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/saved-filters/:filterId',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const filterId = z.string().uuid().parse(req.params.filterId);
        sendSuccess(req, res, await reportExecutorService.deleteSavedFilter(auth.user.id, filterId));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reportId/execute',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.module.view']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId = z.string().trim().min(1).max(100).parse(req.params.reportId);
        const input = reportExecuteInputSchema.parse(req.body ?? {});
        const result = await reportExecutorService.executeReport(reportId, input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
          triggerType: 'manual',
        });
        sendSuccess(req, res, result, 200, result.pagination);
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 3 — Branded Exports, Background Export Queue & History
  router.get(
    '/exports',
    requireAnyPermission(['reports.history.view', 'reports.export.pdf', 'reports.export.excel', 'reports.export.csv', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const page = z.coerce.number().int().min(1).default(1).parse(req.query.page ?? 1);
        const pageSize = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.pageSize ?? 25);
        const result = await reportExportService.listExports(auth, page, pageSize);
        sendSuccess(req, res, result.items, 200, result.pagination);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/exports/:exportId/status',
    requireAnyPermission(['reports.history.view', 'reports.export.pdf', 'reports.export.excel', 'reports.export.csv', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const exportId = z.string().uuid().parse(req.params.exportId);
        sendSuccess(req, res, await reportExportService.getExportStatus(exportId, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/exports/:exportId/download',
    requireAnyPermission(['reports.history.view', 'reports.export.pdf', 'reports.export.excel', 'reports.export.csv', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const exportId = z.string().uuid().parse(req.params.exportId);
        const file = await reportExportService.downloadExport(exportId, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${sanitizeDownloadFilename(file.fileName, 'export')}"`,
        );
        res.status(200).send(file.buffer);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/executions',
    requireAnyPermission(['reports.history.view', 'reports.list.view', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const page = z.coerce.number().int().min(1).default(1).parse(req.query.page ?? 1);
        const pageSize = z.coerce.number().int().min(1).max(100).default(25).parse(req.query.pageSize ?? 25);
        const result = await reportExportService.listExecutions(auth, page, pageSize);
        sendSuccess(req, res, result.items, 200, result.pagination);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reportId/export',
    requireAnyPermission(['reports.export.pdf', 'reports.export.excel', 'reports.export.csv', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId = z.string().trim().min(1).max(100).parse(req.params.reportId);
        const input = reportExportRequestSchema.parse(req.body ?? {});
        const exported = await reportExportService.requestExport(reportId, input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, exported, exported.status === 'completed' ? 201 : 202);
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 5 — Scheduled Reports & Email Attachment Delivery
  router.get(
    '/schedules',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportSchedulerService.listSchedules(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = createReportScheduleSchema.parse(req.body);
        const created = await reportSchedulerService.createSchedule(input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.patch(
    '/schedules/:id',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        const input = updateReportScheduleSchema.parse(req.body);
        const updated = await reportSchedulerService.updateSchedule(id, input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules/:id/pause',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await reportSchedulerService.setSchedulePaused(id, true, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules/:id/resume',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await reportSchedulerService.setSchedulePaused(id, false, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/schedules/:id/run-now',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(req, res, await reportSchedulerService.runScheduleNow(id, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/schedules/:id',
    requireAnyPermission(['reports.schedule.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const id = z.string().uuid().parse(req.params.id);
        sendSuccess(
          req,
          res,
          await reportSchedulerService.deleteSchedule(id, auth, {
            ipAddress: req.ip ?? null,
            requestId: getRequestId(req),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 6 — Report Sharing & Access Governance
  router.get(
    '/shared-with-me',
    requireAnyPermission(['reports.list.view', 'reports.read', 'reports.share']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportShareService.listSharedWithMe(auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/:reportId/shares',
    requireAnyPermission(['reports.share', 'reports.list.view', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId = z.string().uuid().parse(req.params.reportId);
        sendSuccess(req, res, await reportShareService.listSharesForReport(reportId, auth));
      } catch (err) {
        next(err);
      }
    },
  );

  router.post(
    '/:reportId/shares',
    requireAnyPermission(['reports.share', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId = z.string().uuid().parse(req.params.reportId);
        const input = reportShareInputSchema.parse(req.body);
        const created = await reportShareService.createShare(reportId, input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, created, 201);
      } catch (err) {
        next(err);
      }
    },
  );

  router.delete(
    '/:reportId/shares/:shareId',
    requireAnyPermission(['reports.share', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const reportId = z.string().uuid().parse(req.params.reportId);
        const shareId = z.string().uuid().parse(req.params.shareId);
        sendSuccess(
          req,
          res,
          await reportShareService.revokeShare(reportId, shareId, auth, {
            ipAddress: req.ip ?? null,
            requestId: getRequestId(req),
          }),
        );
      } catch (err) {
        next(err);
      }
    },
  );

  // Phase 8 — Report Management Settings & Branding
  router.get(
    '/settings',
    requireAnyPermission(['reports.settings.manage', 'reports.read']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        sendSuccess(req, res, await reportSettingsService.getSettings());
      } catch (err) {
        next(err);
      }
    },
  );

  router.put(
    '/settings',
    requireAnyPermission(['reports.settings.manage']),
    async (req, res, next) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const input = updateReportSettingsSchema.parse(req.body);
        const updated = await reportSettingsService.updateSettings(input, auth, {
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });
        sendSuccess(req, res, updated);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:domain', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const { domain } = domainParamsSchema.parse(req.params);
      const subType =
        typeof req.query.subType === 'string' && req.query.subType.trim()
          ? req.query.subType.trim()
          : undefined;

      const dataset = await generateScopedReport(auth, domain, subType);

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'reports.view',
        entityType: 'report',
        entityId: subType ? `${domain}:${subType}` : domain,
        ipAddress: req.ip ?? null,
        requestId: getRequestId(req),
      });

      sendSuccess(req, res, dataset);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:domain/pdf', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      if (!auth) throw new UnauthorizedError();
      const { domain } = domainParamsSchema.parse(req.params);
      const subType =
        typeof req.query.subType === 'string' && req.query.subType.trim()
          ? req.query.subType.trim()
          : undefined;

      const dataset = await generateScopedReport(auth, domain, subType);
      const buffer = await renderReportPdf(dataset);

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'reports.export_pdf',
        entityType: 'report',
        entityId: subType ? `${domain}:${subType}` : domain,
        ipAddress: req.ip ?? null,
        requestId: getRequestId(req),
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="revotek-${sanitizeDownloadFilename(subType || domain, domain)}-report.pdf"`,
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
