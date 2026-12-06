import { and, asc, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import type {
  CustomReportDefinition,
  GlobalReportFilters,
  ReportColumnMeta,
  ReportExecuteInput,
  ReportExecuteResponse,
  ReportFilterGroup,
  ReportSavedFilterItem,
  SaveReportFilterInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customers,
  departments,
  elevators,
  employees,
  reportExecutions,
  reportSavedFilters,
  roles,
  sites,
  suppliers,
  users,
} from '../../db/schema/index.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { getScopedEmployeeIds } from '../hr/hr.scope.js';
import { runCeoAnalyticsAdapter } from './adapters/ceo-analytics.adapter.js';
import { runHrWorkforceAdapter, type AdapterOutput } from './adapters/hr-workforce.adapter.js';
import { runOperationsCrmAdapter } from './adapters/operations-crm.adapter.js';
import { runSupplyFinanceGovAdapter } from './adapters/supply-finance-gov.adapter.js';
import { executeCustomReportDefinition } from './custom-builder.compiler.js';
import { applyReportTransforms, type AdapterRow } from './report-filter.utils.js';
import { reportLibraryRepository } from './report-library.repository.js';
import { buildReportSecurityContext, type ReportExecutionSecurityContext } from './report-scope.guard.js';

export interface ExecuteAuditMeta {
  ipAddress: string | null;
  requestId: string | null;
  triggerType?: 'manual' | 'scheduled' | 'api';
  scheduleId?: string | null;
  idempotencyKey?: string | null;
}

export interface ExecuteOptions {
  skipPagination?: boolean;
  respectSelectedIds?: boolean;
  skipExecutionLog?: boolean;
}

export interface ReportFilterOptionsResponse {
  departments: Array<{ id: string; name: string }>;
  employees: Array<{ id: string; name: string; code: string }>;
  customers: Array<{ id: string; name: string; code: string }>;
  suppliers: Array<{ id: string; name: string; code: string }>;
  sites: Array<{ id: string; name: string; building: string | null; customerId: string }>;
  elevators: Array<{ id: string; code: string; name: string; siteId: string }>;
  users: Array<{ id: string; name: string; email: string }>;
  roles?: Array<{ id: string; code: string; name: string }>;
  financialYears: string[];
}

function getCurrentFinancialYears(): string[] {
  const now = new Date();
  const baseYear = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return [
    `${baseYear + 1}-${baseYear + 2}`,
    `${baseYear}-${baseYear + 1}`,
    `${baseYear - 1}-${baseYear}`,
    `${baseYear - 2}-${baseYear - 1}`,
  ];
}

function canViewConfidentialColumns(security: ReportExecutionSecurityContext): boolean {
  if (security.isSuperAdmin || security.hrScope.isPayrollAdmin) return true;
  const perms = new Set(security.auth.permissions);
  return perms.has('payroll.read') || perms.has('employees.salary.read') || perms.has('finance.read');
}

function maskConfidentialRows(
  rows: Array<Record<string, unknown>>,
  columns: ReportColumnMeta[],
  canViewConfidential: boolean,
): Array<Record<string, unknown>> {
  if (canViewConfidential) return rows;
  const confidentialKeys = columns.filter((c) => c.isConfidential).map((c) => c.key);
  if (confidentialKeys.length === 0) return rows;

  return rows.map((row) => {
    const next = { ...row };
    for (const key of confidentialKeys) {
      if (next[key] !== undefined && next[key] !== null) {
        next[key] = '••••••';
      }
    }
    return next;
  });
}

async function resolveSavedFilterConfig(
  userId: string,
  savedFilterId?: string,
): Promise<{ globalFilters?: GlobalReportFilters; filterGroup?: ReportFilterGroup } | null> {
  if (!savedFilterId) return null;
  const db = getDb();
  const [saved] = await db
    .select()
    .from(reportSavedFilters)
    .where(and(eq(reportSavedFilters.id, savedFilterId), eq(reportSavedFilters.userId, userId)))
    .limit(1);
  if (!saved) {
    throw new NotFoundError('Saved report filter not found');
  }
  return saved.filterConfigJson as {
    globalFilters?: GlobalReportFilters;
    filterGroup?: ReportFilterGroup;
  };
}

async function dispatchAdapter(
  dataSourceKey: string,
  security: ReportExecutionSecurityContext,
): Promise<{ output: AdapterOutput; unavailableReason?: string | null }> {
  const hrRes = await runHrWorkforceAdapter(dataSourceKey, security.hrScope);
  if (hrRes) return { output: hrRes };

  const opsRes = await runOperationsCrmAdapter(dataSourceKey, security.hrScope);
  if (opsRes) return { output: opsRes };

  const supplyRes = await runSupplyFinanceGovAdapter(dataSourceKey, security.hrScope);
  if (supplyRes) return { output: supplyRes };

  const ceoRes = await runCeoAnalyticsAdapter(dataSourceKey);
  if (ceoRes) return { output: ceoRes };

  return {
    output: { rows: [], summary: [] },
    unavailableReason: `Data source '${dataSourceKey}' is not yet mapped.`,
  };
}

export const reportExecutorService = {
  async executeReport(
    idOrCode: string,
    input: ReportExecuteInput,
    auth: AuthContext,
    auditMeta: ExecuteAuditMeta,
    options?: ExecuteOptions,
  ): Promise<ReportExecuteResponse> {
    const startedMs = Date.now();
    const report = await reportLibraryRepository.getReportByIdOrCode(idOrCode, auth);
    const security = await buildReportSecurityContext(auth);

    let effectiveInput = input;
    if (input.savedFilterId) {
      const savedCfg = await resolveSavedFilterConfig(auth.user.id, input.savedFilterId);
      if (savedCfg) {
        effectiveInput = {
          ...input,
          globalFilters: input.globalFilters ?? savedCfg.globalFilters,
          filterGroup: input.filterGroup ?? savedCfg.filterGroup,
        };
      }
    }

    const db = getDb();
    let executionId = 'preview';
    if (!options?.skipExecutionLog) {
      const [execRow] = await db
        .insert(reportExecutions)
        .values({
          reportId: report.id,
          scheduleId: auditMeta.scheduleId ?? null,
          triggerType: auditMeta.triggerType ?? 'manual',
          executedByUserId: auth.user.id,
          appliedFiltersJson: {
            globalFilters: effectiveInput.globalFilters ?? {},
            filterGroup: effectiveInput.filterGroup ?? null,
            search: effectiveInput.search ?? null,
            sortBy: effectiveInput.sortBy ?? null,
            sortOrder: effectiveInput.sortOrder ?? 'desc',
          },
          status: 'processing',
          idempotencyKey: auditMeta.idempotencyKey ?? null,
        })
        .returning({ id: reportExecutions.id });
      executionId = execRow?.id ?? executionId;
    }

    try {
      const allowConfidential = canViewConfidentialColumns(security);

      if (report.definitionJson) {
        const customRes = await executeCustomReportDefinition({
          definition: report.definitionJson,
          input: effectiveInput,
          security,
          skipPagination: options?.skipPagination,
        });
        const maskedCustomRows = maskConfidentialRows(
          customRes.rows,
          customRes.columns,
          allowConfidential,
        );
        const durationMs = Date.now() - startedMs;

        if (!options?.skipExecutionLog && executionId !== 'preview') {
          await db
            .update(reportExecutions)
            .set({
              status: 'completed',
              recordCount: customRes.pagination.totalItems,
              durationMs,
              completedAt: new Date(),
            })
            .where(eq(reportExecutions.id, executionId));

          await recordAuditEvent({
            actorUserId: auth.user.id,
            action: 'reports.execute',
            entityType: 'report_execution',
            entityId: executionId,
            ipAddress: auditMeta.ipAddress,
            requestId: auditMeta.requestId,
            afterData: {
              reportId: report.id,
              reportCode: report.code,
              module: report.module,
              totalItems: customRes.pagination.totalItems,
              durationMs,
              customReport: true,
            },
          });
        }

        return {
          report,
          executionId,
          columns: customRes.columns,
          rows: maskedCustomRows,
          summary: customRes.summary,
          totals: allowConfidential ? customRes.totals : {},
          pagination: customRes.pagination,
          unavailableReason: null,
        };
      }

      const { output, unavailableReason } = await dispatchAdapter(report.dataSourceKey, security);
      let rawRows: AdapterRow[] = output.rows;

      if (options?.respectSelectedIds && effectiveInput.selectedIds && effectiveInput.selectedIds.length > 0) {
        const selectedSet = new Set(effectiveInput.selectedIds);
        rawRows = rawRows.filter((r) => selectedSet.has(r.id));
      }

      const safeColumns: ReportColumnMeta[] = report.availableColumns;

      const transformed = applyReportTransforms(rawRows, effectiveInput, safeColumns, {
        skipPagination: options?.skipPagination,
      });

      const maskedRows = maskConfidentialRows(transformed.rows, safeColumns, allowConfidential);
      const durationMs = Date.now() - startedMs;

      if (!options?.skipExecutionLog && executionId !== 'preview') {
        await db
          .update(reportExecutions)
          .set({
            status: 'completed',
            recordCount: transformed.pagination.totalItems,
            durationMs,
            completedAt: new Date(),
          })
          .where(eq(reportExecutions.id, executionId));

        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.execute',
          entityType: 'report_execution',
          entityId: executionId,
          ipAddress: auditMeta.ipAddress,
          requestId: auditMeta.requestId,
          afterData: {
            reportId: report.id,
            reportCode: report.code,
            module: report.module,
            totalItems: transformed.pagination.totalItems,
            durationMs,
          },
        });
      }

      return {
        report,
        executionId,
        columns: safeColumns,
        rows: maskedRows,
        summary: output.summary,
        totals: allowConfidential ? transformed.totals : {},
        pagination: transformed.pagination,
        unavailableReason: unavailableReason ?? null,
      };
    } catch (err) {
      if (!options?.skipExecutionLog && executionId !== 'preview') {
        const message = err instanceof Error ? err.message : 'Report execution failed';
        await db
          .update(reportExecutions)
          .set({
            status: 'failed',
            durationMs: Date.now() - startedMs,
            errorMessage: message.slice(0, 1000),
            completedAt: new Date(),
          })
          .where(eq(reportExecutions.id, executionId));
      }
      throw err;
    }
  },

  async previewCustomReport(
    definition: CustomReportDefinition,
    input: ReportExecuteInput,
    auth: AuthContext,
  ): Promise<Omit<ReportExecuteResponse, 'report'>> {
    const security = await buildReportSecurityContext(auth);
    const allowConfidential = canViewConfidentialColumns(security);
    const res = await executeCustomReportDefinition({
      definition,
      input,
      security,
    });
    return {
      executionId: 'preview',
      columns: res.columns,
      rows: maskConfidentialRows(res.rows, res.columns, allowConfidential),
      summary: res.summary,
      totals: allowConfidential ? res.totals : {},
      pagination: res.pagination,
      unavailableReason: null,
    };
  },

  async getFilterOptions(auth: AuthContext): Promise<ReportFilterOptionsResponse> {
    const db = getDb();
    const security = await buildReportSecurityContext(auth);
    const perms = new Set(auth.permissions);
    const superAdmin = security.isSuperAdmin;

    const deptRows = await db
      .select({ id: departments.id, name: departments.name })
      .from(departments)
      .where(isNull(departments.deletedAt))
      .orderBy(asc(departments.name));

    let empList: ReportFilterOptionsResponse['employees'] = [];
    if (superAdmin || perms.has('employees.read') || perms.has('hr.read') || perms.has('attendance.read') || perms.has('leave.read')) {
      const allowedIds = getScopedEmployeeIds(security.hrScope);
      const empWhere =
        allowedIds && allowedIds.length > 0
          ? and(isNull(employees.deletedAt), inArray(employees.id, allowedIds))
          : allowedIds && allowedIds.length === 0
            ? eq(employees.id, '00000000-0000-0000-0000-000000000000')
            : isNull(employees.deletedAt);
      const eRows = await db
        .select({ id: employees.id, fullName: employees.fullName, employeeCode: employees.employeeCode })
        .from(employees)
        .where(empWhere)
        .orderBy(asc(employees.fullName));
      empList = eRows.map((e) => ({ id: e.id, name: e.fullName, code: e.employeeCode }));
    }

    let custList: ReportFilterOptionsResponse['customers'] = [];
    let siteList: ReportFilterOptionsResponse['sites'] = [];
    let elevList: ReportFilterOptionsResponse['elevators'] = [];
    if (superAdmin || perms.has('customers.read') || perms.has('amc.read') || perms.has('service.read') || perms.has('tasks.read')) {
      const cRows = await db
        .select({ id: customers.id, companyName: customers.companyName, customerCode: customers.customerCode })
        .from(customers)
        .where(isNull(customers.deletedAt))
        .orderBy(asc(customers.companyName));
      custList = cRows.map((c) => ({ id: c.id, name: c.companyName, code: c.customerCode }));

      const sRows = await db
        .select({
          id: sites.id,
          siteName: sites.siteName,
          buildingName: sites.buildingName,
          customerId: sites.customerId,
        })
        .from(sites)
        .where(isNull(sites.deletedAt))
        .orderBy(asc(sites.siteName));
      siteList = sRows.map((s) => ({
        id: s.id,
        name: s.siteName,
        building: s.buildingName,
        customerId: s.customerId,
      }));

      const elRows = await db
        .select({
          id: elevators.id,
          elevatorCode: elevators.elevatorCode,
          elevatorName: elevators.elevatorName,
          siteId: elevators.siteId,
        })
        .from(elevators)
        .where(isNull(elevators.deletedAt))
        .orderBy(asc(elevators.elevatorCode));
      elevList = elRows.map((el) => ({
        id: el.id,
        code: el.elevatorCode,
        name: el.elevatorName,
        siteId: el.siteId,
      }));
    }

    let suppList: ReportFilterOptionsResponse['suppliers'] = [];
    if (superAdmin || perms.has('purchases.read') || perms.has('inventory.read') || perms.has('finance.read')) {
      const supRows = await db
        .select({ id: suppliers.id, name: suppliers.name, supplierCode: suppliers.supplierCode })
        .from(suppliers)
        .where(isNull(suppliers.deletedAt))
        .orderBy(asc(suppliers.name));
      suppList = supRows.map((s) => ({ id: s.id, name: s.name, code: s.supplierCode }));
    }

    let userList: ReportFilterOptionsResponse['users'] = [];
    if (superAdmin || perms.has('users.read') || perms.has('reports.read')) {
      const uRows = await db
        .select({ id: users.id, fullName: users.fullName, email: users.email })
        .from(users)
        .where(isNull(users.deletedAt))
        .orderBy(asc(users.fullName));
      userList = uRows.map((u) => ({ id: u.id, name: u.fullName, email: u.email }));
    }

    const roleRows = await db
      .select({ id: roles.id, code: roles.code, name: roles.name })
      .from(roles)
      .where(eq(roles.isActive, true))
      .orderBy(asc(roles.name));

    return {
      departments: deptRows,
      employees: empList,
      customers: custList,
      suppliers: suppList,
      sites: siteList,
      elevators: elevList,
      users: userList,
      roles: roleRows,
      financialYears: getCurrentFinancialYears(),
    };
  },

  async listSavedFilters(userId: string, reportId?: string): Promise<ReportSavedFilterItem[]> {
    const db = getDb();
    const conds = [eq(reportSavedFilters.userId, userId)];
    if (reportId) {
      conds.push(or(eq(reportSavedFilters.reportId, reportId), isNull(reportSavedFilters.reportId))!);
    }
    const rows = await db
      .select()
      .from(reportSavedFilters)
      .where(and(...conds))
      .orderBy(desc(reportSavedFilters.isDefault), desc(reportSavedFilters.createdAt));

    return rows.map((r) => ({
      id: r.id,
      reportId: r.reportId,
      userId: r.userId,
      name: r.name,
      filterConfig: r.filterConfigJson as ReportSavedFilterItem['filterConfig'],
      isDefault: r.isDefault,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async saveFilter(userId: string, input: SaveReportFilterInput): Promise<ReportSavedFilterItem> {
    const db = getDb();
    if (input.isDefault) {
      await db
        .update(reportSavedFilters)
        .set({ isDefault: false })
        .where(
          input.reportId
            ? and(eq(reportSavedFilters.userId, userId), eq(reportSavedFilters.reportId, input.reportId))
            : and(eq(reportSavedFilters.userId, userId), isNull(reportSavedFilters.reportId)),
        );
    }

    const [created] = await db
      .insert(reportSavedFilters)
      .values({
        reportId: input.reportId ?? null,
        userId,
        name: input.name,
        filterConfigJson: input.filterConfig,
        isDefault: input.isDefault,
      })
      .returning();

    return {
      id: created!.id,
      reportId: created!.reportId,
      userId: created!.userId,
      name: created!.name,
      filterConfig: created!.filterConfigJson as ReportSavedFilterItem['filterConfig'],
      isDefault: created!.isDefault,
      createdAt: created!.createdAt.toISOString(),
    };
  },

  async deleteSavedFilter(userId: string, filterId: string): Promise<{ deleted: true }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(reportSavedFilters)
      .where(and(eq(reportSavedFilters.id, filterId), eq(reportSavedFilters.userId, userId)))
      .limit(1);
    if (!existing) {
      throw new NotFoundError('Saved report filter not found');
    }
    await db.delete(reportSavedFilters).where(eq(reportSavedFilters.id, filterId));
    return { deleted: true };
  },
};
