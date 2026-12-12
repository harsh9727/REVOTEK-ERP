import crypto from 'node:crypto';
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import type {
  CreateCustomReportInput,
  ListReportLibraryQuery,
  ReportCategory,
  ReportColumnMeta,
  ReportDashboardSummary,
  ReportDefinitionItem,
  ReportExecutionItem,
  ReportFilterKey,
  ReportType,
  ReportVisibility,
  UpdateCustomReportInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  employees,
  reportDefinitions,
  reportExecutions,
  reportExports,
  reportFavorites,
  reportSchedules,
  reportShares,
  users,
} from '../../db/schema/index.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import {
  buildColumnsFromDefinition,
  resolveBuilderSource,
} from './custom-builder.compiler.js';
import { SYSTEM_REPORT_CATALOG } from './report-catalog.js';
import {
  assertCanAccessReportDefinition,
  canAccessReportDefinition,
  isSuperAdminAuth,
} from './report-scope.guard.js';

let catalogSyncedOnce = false;
let syncPromise: Promise<void> | null = null;

export async function syncSystemReportCatalog(force = false): Promise<void> {
  if (catalogSyncedOnce && !force) return;
  if (syncPromise && !force) return syncPromise;

  const runSync = async () => {
    const db = getDb();
    for (const item of SYSTEM_REPORT_CATALOG) {
      await db
        .insert(reportDefinitions)
        .values({
          code: item.code,
          name: item.name,
          description: item.description,
          category: item.category,
          module: item.module,
          reportType: item.reportType,
          isSystem: true,
          isTemplate: false,
          dataSourceKey: item.dataSourceKey,
          availableFiltersJson: item.availableFilters,
          availableColumnsJson: item.availableColumns,
          requiredPermissions: item.requiredPermissions,
          visibility: 'company',
          isConfidential: item.isConfidential ?? false,
          recordEntityType: item.recordEntityType ?? null,
          recordRouteBase: item.recordRouteBase ?? null,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: reportDefinitions.code,
          set: {
            name: item.name,
            description: item.description,
            category: item.category,
            module: item.module,
            reportType: item.reportType,
            dataSourceKey: item.dataSourceKey,
            availableFiltersJson: item.availableFilters,
            availableColumnsJson: item.availableColumns,
            requiredPermissions: item.requiredPermissions,
            isConfidential: item.isConfidential ?? false,
            recordEntityType: item.recordEntityType ?? null,
            recordRouteBase: item.recordRouteBase ?? null,
          },
        });
    }
    catalogSyncedOnce = true;
  };

  syncPromise = runSync().finally(() => {
    syncPromise = null;
  });
  return syncPromise;
}

export async function getUserContextIds(auth: AuthContext): Promise<{
  sharedReportIds: Set<string>;
  userDepartmentId: string | null;
}> {
  const db = getDb();
  const roleIds = auth.roles.map((r) => r.id);

  const [empRow] = await db
    .select({ departmentId: employees.departmentId })
    .from(employees)
    .where(eq(employees.userId, auth.user.id))
    .limit(1);
  const userDepartmentId = empRow?.departmentId ?? null;

  const shareConditions = [eq(reportShares.targetUserId, auth.user.id)];
  if (userDepartmentId) {
    shareConditions.push(eq(reportShares.targetDepartmentId, userDepartmentId));
  }
  if (roleIds.length > 0) {
    shareConditions.push(inArray(reportShares.targetRoleId, roleIds));
  }

  const shareRows = await db
    .select({ reportId: reportShares.reportId })
    .from(reportShares)
    .where(or(...shareConditions));

  return {
    sharedReportIds: new Set(shareRows.map((s) => s.reportId)),
    userDepartmentId,
  };
}

function mapReportRow(
  row: typeof reportDefinitions.$inferSelect,
  ownerName: string | null,
  favoriteSet: Set<string>,
  statsByReport: Map<string, { count: number; lastExecutedAt: string | null }>,
): ReportDefinitionItem {
  const stat = statsByReport.get(row.id);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description ?? null,
    category: row.category as ReportCategory,
    module: row.module,
    reportType: row.reportType as ReportType,
    isSystem: row.isSystem,
    isTemplate: row.isTemplate,
    dataSourceKey: row.dataSourceKey,
    availableFilters: Array.isArray(row.availableFiltersJson)
      ? (row.availableFiltersJson as ReportFilterKey[])
      : [],
    availableColumns: Array.isArray(row.availableColumnsJson)
      ? (row.availableColumnsJson as ReportColumnMeta[])
      : [],
    requiredPermissions: Array.isArray(row.requiredPermissions)
      ? (row.requiredPermissions as string[])
      : [],
    ownerUserId: row.ownerUserId ?? null,
    ownerName,
    departmentId: row.departmentId ?? null,
    visibility: row.visibility as ReportVisibility,
    isConfidential: row.isConfidential,
    isActive: row.isActive,
    isFavorite: favoriteSet.has(row.id),
    lastExecutedAt: stat?.lastExecutedAt ?? null,
    executionCount: stat?.count ?? 0,
    definitionJson: (row.definitionJson as ReportDefinitionItem['definitionJson']) ?? null,
    recordEntityType: row.recordEntityType ?? null,
    recordRouteBase: row.recordRouteBase ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const reportLibraryRepository = {
  async listPermittedDefinitions(auth: AuthContext, includeInactive = false) {
    await syncSystemReportCatalog();
    const db = getDb();
    const { sharedReportIds, userDepartmentId } = await getUserContextIds(auth);

    const rows = await db
      .select({
        report: reportDefinitions,
        ownerName: users.fullName,
      })
      .from(reportDefinitions)
      .leftJoin(users, eq(reportDefinitions.ownerUserId, users.id))
      .where(
        includeInactive
          ? isNull(reportDefinitions.deletedAt)
          : and(isNull(reportDefinitions.deletedAt), eq(reportDefinitions.isActive, true)),
      )
      .orderBy(reportDefinitions.code);

    return rows.filter(({ report }) =>
      canAccessReportDefinition(
        auth,
        {
          isSystem: report.isSystem,
          ownerUserId: report.ownerUserId,
          visibility: report.visibility,
          departmentId: report.departmentId,
          requiredPermissions: Array.isArray(report.requiredPermissions)
            ? (report.requiredPermissions as string[])
            : [],
          isConfidential: report.isConfidential,
        },
        {
          sharedReportIds,
          reportId: report.id,
          userDepartmentId,
        },
      ),
    );
  },

  async listLibrary(query: ListReportLibraryQuery, auth: AuthContext) {
    const db = getDb();
    const permitted = await this.listPermittedDefinitions(auth, query.includeInactive ?? false);

    const favRows = await db
      .select({ reportId: reportFavorites.reportId })
      .from(reportFavorites)
      .where(eq(reportFavorites.userId, auth.user.id));
    const favoriteSet = new Set(favRows.map((f) => f.reportId));

    const statsRows = await db
      .select({
        reportId: reportExecutions.reportId,
        count: sql<number>`count(*)::int`,
        lastExecutedAt: sql<Date | null>`max(${reportExecutions.createdAt})`,
      })
      .from(reportExecutions)
      .where(eq(reportExecutions.executedByUserId, auth.user.id))
      .groupBy(reportExecutions.reportId);

    const statsByReport = new Map<string, { count: number; lastExecutedAt: string | null }>(
      statsRows.map((s) => [
        s.reportId,
        {
          count: Number(s.count ?? 0),
          lastExecutedAt: s.lastExecutedAt ? new Date(s.lastExecutedAt).toISOString() : null,
        },
      ]),
    );

    let items = permitted.map(({ report, ownerName }) =>
      mapReportRow(report, ownerName ?? null, favoriteSet, statsByReport),
    );

    if (query.category) {
      items = items.filter((i) => i.category === query.category);
    }
    if (query.module) {
      items = items.filter((i) => i.module === query.module);
    }
    if (query.reportType) {
      items = items.filter((i) => i.reportType === query.reportType);
    }
    if (query.onlyFavorites) {
      items = items.filter((i) => i.isFavorite);
    }
    if (query.onlyCustom) {
      items = items.filter((i) => !i.isSystem && !i.isTemplate);
    }
    if (query.onlyTemplates) {
      items = items.filter((i) => i.isTemplate);
    }
    if (query.onlyMine) {
      items = items.filter((i) => i.ownerUserId === auth.user.id);
    }
    if (query.onlyRecent) {
      items = items
        .filter((i) => Boolean(i.lastExecutedAt))
        .sort((a, b) => (b.lastExecutedAt ?? '').localeCompare(a.lastExecutedAt ?? ''));
    }
    if (query.search) {
      const term = query.search.toLowerCase();
      items = items.filter(
        (i) =>
          i.name.toLowerCase().includes(term) ||
          i.code.toLowerCase().includes(term) ||
          i.module.toLowerCase().includes(term) ||
          (i.description ?? '').toLowerCase().includes(term),
      );
    }

    const totalItems = items.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / query.pageSize));
    const start = (query.page - 1) * query.pageSize;
    const paged = items.slice(start, start + query.pageSize);

    return {
      items: paged,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages,
      },
    };
  },

  async getCategoriesSummary(auth: AuthContext) {
    const permitted = await this.listPermittedDefinitions(auth, false);
    const counts = new Map<string, number>();
    for (const { report } of permitted) {
      counts.set(report.category, (counts.get(report.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([category, count]) => ({
      category,
      count,
    }));
  },

  async getReportByIdOrCode(idOrCode: string, auth: AuthContext): Promise<ReportDefinitionItem> {
    await syncSystemReportCatalog();
    const db = getDb();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);

    const [row] = await db
      .select({
        report: reportDefinitions,
        ownerName: users.fullName,
      })
      .from(reportDefinitions)
      .leftJoin(users, eq(reportDefinitions.ownerUserId, users.id))
      .where(
        and(
          isNull(reportDefinitions.deletedAt),
          isUuid ? eq(reportDefinitions.id, idOrCode) : eq(reportDefinitions.code, idOrCode),
        ),
      )
      .limit(1);

    if (!row) {
      throw new NotFoundError('Report definition not found.');
    }

    const { sharedReportIds, userDepartmentId } = await getUserContextIds(auth);
    assertCanAccessReportDefinition(
      auth,
      {
        isSystem: row.report.isSystem,
        ownerUserId: row.report.ownerUserId,
        visibility: row.report.visibility,
        departmentId: row.report.departmentId,
        requiredPermissions: Array.isArray(row.report.requiredPermissions)
          ? (row.report.requiredPermissions as string[])
          : [],
        isConfidential: row.report.isConfidential,
      },
      {
        sharedReportIds,
        reportId: row.report.id,
        userDepartmentId,
      },
    );

    const [fav] = await db
      .select({ id: reportFavorites.id })
      .from(reportFavorites)
      .where(and(eq(reportFavorites.reportId, row.report.id), eq(reportFavorites.userId, auth.user.id)))
      .limit(1);

    const [stat] = await db
      .select({
        count: sql<number>`count(*)::int`,
        lastExecutedAt: sql<Date | null>`max(${reportExecutions.createdAt})`,
      })
      .from(reportExecutions)
      .where(eq(reportExecutions.reportId, row.report.id));

    const statsMap = new Map<string, { count: number; lastExecutedAt: string | null }>([
      [
        row.report.id,
        {
          count: Number(stat?.count ?? 0),
          lastExecutedAt: stat?.lastExecutedAt ? new Date(stat.lastExecutedAt).toISOString() : null,
        },
      ],
    ]);

    return mapReportRow(
      row.report,
      row.ownerName ?? null,
      fav ? new Set([row.report.id]) : new Set(),
      statsMap,
    );
  },

  async toggleFavorite(reportId: string, auth: AuthContext) {
    const report = await this.getReportByIdOrCode(reportId, auth);
    const db = getDb();
    const [existing] = await db
      .select({ id: reportFavorites.id })
      .from(reportFavorites)
      .where(
        and(eq(reportFavorites.reportId, report.id), eq(reportFavorites.userId, auth.user.id)),
      )
      .limit(1);

    if (existing) {
      await db.delete(reportFavorites).where(eq(reportFavorites.id, existing.id));
      return { reportId: report.id, isFavorite: false };
    }

    await db.insert(reportFavorites).values({
      reportId: report.id,
      userId: auth.user.id,
    });
    return { reportId: report.id, isFavorite: true };
  },

  async getDashboardSummary(auth: AuthContext): Promise<ReportDashboardSummary> {
    const permitted = await this.listPermittedDefinitions(auth, false);
    const permittedIds = permitted.map((p) => p.report.id);

    if (permittedIds.length === 0) {
      return {
        kpis: {
          totalAvailableReports: 0,
          reportsGeneratedToday: 0,
          scheduledReports: 0,
          failedReportJobs: 0,
          totalExports: 0,
          pendingReportJobs: 0,
          mostViewedReportName: null,
          mostViewedReportCount: 0,
        },
        monthlyGeneration: [],
        moduleUsage: [],
        exportFormatStats: [],
        topReports: [],
        scheduledVsManual: [],
        recentActivity: [],
      };
    }

    const db = getDb();
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setUTCMonth(sixMonthsAgo.getUTCMonth() - 5);
    sixMonthsAgo.setUTCDate(1);
    sixMonthsAgo.setUTCHours(0, 0, 0, 0);

    const [todayRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportExecutions)
      .where(
        and(
          inArray(reportExecutions.reportId, permittedIds),
          gte(reportExecutions.createdAt, startOfToday),
        ),
      );

    const [schedRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportSchedules)
      .where(
        and(
          inArray(reportSchedules.reportId, permittedIds),
          isNull(reportSchedules.deletedAt),
          eq(reportSchedules.isEnabled, true),
        ),
      );

    const [failedExecRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportExecutions)
      .where(
        and(
          inArray(reportExecutions.reportId, permittedIds),
          eq(reportExecutions.status, 'failed'),
        ),
      );

    const [exportsTotalRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportExports)
      .where(inArray(reportExports.reportId, permittedIds));

    const [pendingJobsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reportExports)
      .where(
        and(
          inArray(reportExports.reportId, permittedIds),
          inArray(reportExports.status, ['pending', 'processing']),
        ),
      );

    const topRows = await db
      .select({
        reportId: reportDefinitions.id,
        code: reportDefinitions.code,
        name: reportDefinitions.name,
        category: reportDefinitions.category,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExecutions)
      .innerJoin(reportDefinitions, eq(reportExecutions.reportId, reportDefinitions.id))
      .where(inArray(reportExecutions.reportId, permittedIds))
      .groupBy(reportDefinitions.id, reportDefinitions.code, reportDefinitions.name, reportDefinitions.category)
      .orderBy(desc(sql`count(*)`))
      .limit(8);

    const monthlyExecRows = await db
      .select({
        month: sql<string>`to_char(${reportExecutions.createdAt}, 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExecutions)
      .where(
        and(
          inArray(reportExecutions.reportId, permittedIds),
          gte(reportExecutions.createdAt, sixMonthsAgo),
        ),
      )
      .groupBy(sql`to_char(${reportExecutions.createdAt}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${reportExecutions.createdAt}, 'YYYY-MM')`);

    const monthlyExportRows = await db
      .select({
        month: sql<string>`to_char(${reportExports.createdAt}, 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExports)
      .where(
        and(
          inArray(reportExports.reportId, permittedIds),
          gte(reportExports.createdAt, sixMonthsAgo),
        ),
      )
      .groupBy(sql`to_char(${reportExports.createdAt}, 'YYYY-MM')`);

    const exportMap = new Map(monthlyExportRows.map((r) => [r.month, Number(r.count ?? 0)]));
    const execMap = new Map(monthlyExecRows.map((r) => [r.month, Number(r.count ?? 0)]));
    const allMonths = Array.from(new Set([...execMap.keys(), ...exportMap.keys()])).sort();
    const monthlyGeneration = allMonths.map((month) => ({
      month,
      executions: execMap.get(month) ?? 0,
      exports: exportMap.get(month) ?? 0,
    }));

    const moduleUsageRows = await db
      .select({
        module: reportDefinitions.module,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExecutions)
      .innerJoin(reportDefinitions, eq(reportExecutions.reportId, reportDefinitions.id))
      .where(inArray(reportExecutions.reportId, permittedIds))
      .groupBy(reportDefinitions.module)
      .orderBy(desc(sql`count(*)`))
      .limit(10);

    const formatRows = await db
      .select({
        format: reportExports.exportFormat,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExports)
      .where(inArray(reportExports.reportId, permittedIds))
      .groupBy(reportExports.exportFormat);

    const triggerRows = await db
      .select({
        triggerType: reportExecutions.triggerType,
        count: sql<number>`count(*)::int`,
      })
      .from(reportExecutions)
      .where(inArray(reportExecutions.reportId, permittedIds))
      .groupBy(reportExecutions.triggerType);

    const recentRows = await db
      .select({
        exec: reportExecutions,
        reportCode: reportDefinitions.code,
        reportName: reportDefinitions.name,
        category: reportDefinitions.category,
        executedByName: users.fullName,
      })
      .from(reportExecutions)
      .innerJoin(reportDefinitions, eq(reportExecutions.reportId, reportDefinitions.id))
      .leftJoin(users, eq(reportExecutions.executedByUserId, users.id))
      .where(inArray(reportExecutions.reportId, permittedIds))
      .orderBy(desc(reportExecutions.createdAt))
      .limit(10);

    const recentActivity: ReportExecutionItem[] = recentRows.map((r) => ({
      id: r.exec.id,
      reportId: r.exec.reportId,
      reportCode: r.reportCode,
      reportName: r.reportName,
      category: r.category as ReportCategory,
      scheduleId: r.exec.scheduleId ?? null,
      triggerType: r.exec.triggerType as 'manual' | 'scheduled' | 'api',
      executedByUserId: r.exec.executedByUserId ?? null,
      executedByName: r.executedByName ?? null,
      appliedFilters: (r.exec.appliedFiltersJson as Record<string, unknown>) ?? {},
      status: r.exec.status,
      recordCount: r.exec.recordCount,
      durationMs: r.exec.durationMs ?? null,
      errorMessage: r.exec.errorMessage ?? null,
      startedAt: r.exec.startedAt.toISOString(),
      completedAt: r.exec.completedAt ? r.exec.completedAt.toISOString() : null,
      createdAt: r.exec.createdAt.toISOString(),
    }));

    return {
      kpis: {
        totalAvailableReports: permitted.length,
        reportsGeneratedToday: Number(todayRow?.count ?? 0),
        scheduledReports: Number(schedRow?.count ?? 0),
        failedReportJobs: Number(failedExecRow?.count ?? 0),
        totalExports: Number(exportsTotalRow?.count ?? 0),
        pendingReportJobs: Number(pendingJobsRow?.count ?? 0),
        mostViewedReportName: topRows[0]?.name ?? null,
        mostViewedReportCount: Number(topRows[0]?.count ?? 0),
      },
      monthlyGeneration,
      moduleUsage: moduleUsageRows.map((m) => ({
        module: m.module,
        label: m.module.toUpperCase(),
        count: Number(m.count ?? 0),
      })),
      exportFormatStats: formatRows.map((f) => ({
        format: f.format.toUpperCase(),
        count: Number(f.count ?? 0),
      })),
      topReports: topRows.map((t) => ({
        reportId: t.reportId,
        code: t.code,
        name: t.name,
        category: t.category,
        count: Number(t.count ?? 0),
      })),
      scheduledVsManual: triggerRows.map((t) => ({
        triggerType: t.triggerType,
        count: Number(t.count ?? 0),
      })),
      recentActivity,
    };
  },

  async createCustomReport(
    input: CreateCustomReportInput,
    auth: AuthContext,
  ): Promise<ReportDefinitionItem> {
    const db = getDb();
    const source = resolveBuilderSource(input.definition.dataSourceKey, auth);
    const availableColumns = buildColumnsFromDefinition(source, input.definition);
    const code = `REP-CUST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const [created] = await db
      .insert(reportDefinitions)
      .values({
        code,
        name: input.name,
        description: input.description || null,
        category: input.category,
        module: source.module,
        reportType: input.reportType,
        isSystem: false,
        isTemplate: input.isTemplate,
        dataSourceKey: source.key,
        definitionJson: input.definition,
        availableFiltersJson: ['dateRange', 'financialYear', 'departmentId', 'status'],
        availableColumnsJson: availableColumns,
        requiredPermissions: source.requiredPermissions,
        ownerUserId: auth.user.id,
        departmentId: input.departmentId ?? null,
        visibility: input.visibility,
        isConfidential:
          input.isConfidential || availableColumns.some((c) => Boolean(c.isConfidential)),
        isActive: true,
        createdBy: auth.user.id,
        updatedBy: auth.user.id,
      })
      .returning();

    return this.getReportByIdOrCode(created!.id, auth);
  },

  async updateCustomReport(
    id: string,
    input: UpdateCustomReportInput,
    auth: AuthContext,
  ): Promise<ReportDefinitionItem> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportDefinitions)
      .where(and(eq(reportDefinitions.id, id), isNull(reportDefinitions.deletedAt)))
      .limit(1);

    if (!existing) throw new NotFoundError('Custom report not found');
    if (existing.isSystem) {
      throw new ForbiddenError('Built-in system reports cannot be overwritten; duplicate it instead.');
    }

    const superAdmin = isSuperAdminAuth(auth);
    let canEditShare = false;
    if (!superAdmin && existing.ownerUserId !== auth.user.id) {
      const shares = await db
        .select()
        .from(reportShares)
        .where(
          and(
            eq(reportShares.reportId, id),
            eq(reportShares.targetUserId, auth.user.id),
            eq(reportShares.canEdit, true),
          ),
        )
        .limit(1);
      canEditShare = shares.length > 0;
    }

    if (!superAdmin && existing.ownerUserId !== auth.user.id && !canEditShare) {
      throw new ForbiddenError('You do not have permission to edit this custom report.');
    }

    const patch: Record<string, unknown> = { updatedBy: auth.user.id };
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) patch.description = input.description || null;
    if (input.category !== undefined) patch.category = input.category;
    if (input.reportType !== undefined) patch.reportType = input.reportType;
    if (input.isTemplate !== undefined) patch.isTemplate = input.isTemplate;
    if (input.visibility !== undefined) patch.visibility = input.visibility;
    if (input.departmentId !== undefined) patch.departmentId = input.departmentId ?? null;
    if (input.isConfidential !== undefined) patch.isConfidential = input.isConfidential;
    if (input.isActive !== undefined) patch.isActive = input.isActive;

    if (input.definition) {
      const source = resolveBuilderSource(input.definition.dataSourceKey, auth);
      const cols = buildColumnsFromDefinition(source, input.definition);
      patch.module = source.module;
      patch.dataSourceKey = source.key;
      patch.definitionJson = input.definition;
      patch.availableColumnsJson = cols;
      patch.requiredPermissions = source.requiredPermissions;
    }

    await db.update(reportDefinitions).set(patch).where(eq(reportDefinitions.id, id));
    return this.getReportByIdOrCode(id, auth);
  },

  async duplicateCustomReport(id: string, auth: AuthContext): Promise<ReportDefinitionItem> {
    const sourceReport = await this.getReportByIdOrCode(id, auth);
    const db = getDb();
    const code = `REP-COPY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const [created] = await db
      .insert(reportDefinitions)
      .values({
        code,
        name: `${sourceReport.name} (Copy)`.slice(0, 160),
        description: sourceReport.description,
        category: sourceReport.category,
        module: sourceReport.module,
        reportType: sourceReport.reportType,
        isSystem: false,
        isTemplate: false,
        dataSourceKey: sourceReport.dataSourceKey,
        definitionJson: sourceReport.definitionJson,
        availableFiltersJson: sourceReport.availableFilters,
        availableColumnsJson: sourceReport.availableColumns,
        requiredPermissions: sourceReport.requiredPermissions,
        ownerUserId: auth.user.id,
        departmentId: sourceReport.departmentId,
        visibility: 'private',
        isConfidential: sourceReport.isConfidential,
        recordEntityType: sourceReport.recordEntityType ?? null,
        recordRouteBase: sourceReport.recordRouteBase ?? null,
        isActive: true,
        createdBy: auth.user.id,
        updatedBy: auth.user.id,
      })
      .returning();

    return this.getReportByIdOrCode(created!.id, auth);
  },

  async archiveCustomReport(id: string, auth: AuthContext): Promise<{ archived: true; id: string }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportDefinitions)
      .where(and(eq(reportDefinitions.id, id), isNull(reportDefinitions.deletedAt)))
      .limit(1);

    if (!existing) throw new NotFoundError('Report not found');
    if (existing.isSystem) {
      throw new ForbiddenError('Built-in system reports cannot be archived.');
    }

    const superAdmin = isSuperAdminAuth(auth);
    if (!superAdmin && existing.ownerUserId !== auth.user.id) {
      throw new ForbiddenError('Only the report owner or an administrator can archive this custom report.');
    }

    await db
      .update(reportDefinitions)
      .set({ isActive: false, archivedAt: new Date(), updatedBy: auth.user.id })
      .where(eq(reportDefinitions.id, id));

    return { archived: true, id };
  },
};
