import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { desc, eq, sql } from 'drizzle-orm';
import type {
  GlobalReportFilters,
  ReportExecuteInput,
  ReportExecuteResponse,
  ReportExecutionItem,
  ReportExportFormat,
  ReportExportItem,
  ReportExportRequestInput,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import {
  mediaAssets,
  reportDefinitions,
  reportExecutions,
  reportExports,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { renderEnterpriseReportCsv } from './exporters/csv-exporter.js';
import { renderEnterpriseReportExcel } from './exporters/excel-exporter.js';
import { renderEnterpriseReportPdf } from './exporters/pdf-exporter.js';
import { getReportBrandingContext } from './report-branding.helper.js';
import { reportExecutorService } from './report-executor.service.js';
import { getUserContextIds } from './report-library.repository.js';
import { reportShareService } from './report-share.service.js';
import {
  buildReportSecurityContext,
  canAccessReportDefinition,
  isSuperAdminAuth,
} from './report-scope.guard.js';

const LOCAL_EXPORT_DIR = path.resolve(process.cwd(), '.data', 'report-exports');

const MIME_BY_FORMAT: Record<ReportExportFormat, string> = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv; charset=utf-8',
};

function sanitizeSegment(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'report';
}

export function describeAppliedFilters(gf?: GlobalReportFilters, search?: string): string {
  const parts: string[] = [];
  if (gf?.datePreset && gf.datePreset !== 'all') parts.push(`Preset: ${gf.datePreset}`);
  if (gf?.financialYear) parts.push(`FY: ${gf.financialYear}`);
  if (gf?.fromDate) parts.push(`From: ${gf.fromDate}`);
  if (gf?.toDate) parts.push(`To: ${gf.toDate}`);
  if (gf?.status && gf.status !== 'all') parts.push(`Status: ${gf.status}`);
  if (gf?.priority && gf.priority !== 'all') parts.push(`Priority: ${gf.priority}`);
  if (gf?.building) parts.push(`Building: ${gf.building}`);
  if (gf?.minAmount !== undefined) parts.push(`Min Amount: ${gf.minAmount}`);
  if (gf?.maxAmount !== undefined) parts.push(`Max Amount: ${gf.maxAmount}`);
  if (search) parts.push(`Search: "${search}"`);
  return parts.length > 0 ? parts.join(' | ') : 'All Records (Default)';
}

export async function renderReportArtifactBuffer(params: {
  result: ReportExecuteResponse;
  format: ReportExportFormat;
  executedByName: string;
  appliedFiltersText: string;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  const branding = await getReportBrandingContext();
  const { result, format, executedByName, appliedFiltersText } = params;

  if (format === 'csv') {
    return {
      buffer: renderEnterpriseReportCsv({
        columns: result.columns,
        rows: result.rows,
      }),
      mimeType: MIME_BY_FORMAT.csv,
    };
  }

  if (format === 'xlsx') {
    return {
      buffer: await renderEnterpriseReportExcel({
        report: result.report,
        columns: result.columns,
        rows: result.rows,
        summary: result.summary,
        totals: result.totals,
        branding,
        executedByName,
        appliedFiltersText,
      }),
      mimeType: MIME_BY_FORMAT.xlsx,
    };
  }

  return {
    buffer: await renderEnterpriseReportPdf({
      report: result.report,
      columns: result.columns,
      rows: result.rows,
      summary: result.summary,
      totals: result.totals,
      branding,
      executedByName,
      appliedFiltersText,
    }),
    mimeType: MIME_BY_FORMAT.pdf,
  };
}

async function storeExportArtifact(params: {
  exportId: string;
  fileName: string;
  mimeType: string;
  format: ReportExportFormat;
  buffer: Buffer;
  ownerUserId: string;
}): Promise<string | null> {
  const { exportId, fileName, mimeType, format, buffer, ownerUserId } = params;
  const db = getDb();

  // Save local fallback copy so downloads always succeed even without external object store
  await fs.mkdir(LOCAL_EXPORT_DIR, { recursive: true });
  await fs.writeFile(path.join(LOCAL_EXPORT_DIR, `${exportId}.${format}`), buffer);

  const env = getEnv();
  if (
    env.NODE_ENV !== 'test' &&
    env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET
  ) {
    try {
      cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        api_secret: env.CLOUDINARY_API_SECRET,
        secure: true,
      });
      const publicId = `revotek-erp/reports/${exportId}_${crypto.randomUUID().slice(0, 8)}`;
      const uploaded = await new Promise<{ secure_url?: string; bytes?: number }>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            resource_type: 'raw',
            type: 'authenticated',
            public_id: publicId,
            filename_override: fileName,
          },
          (err, res) => {
            if (err || !res) reject(err ?? new Error('Upload failed'));
            else resolve(res);
          },
        );
        stream.end(buffer);
      });

      const [asset] = await db
        .insert(mediaAssets)
        .values({
          provider: 'cloudinary',
          publicId,
          resourceType: 'raw',
          deliveryType: 'authenticated',
          secureUrl: uploaded.secure_url ?? null,
          format,
          bytes: uploaded.bytes ?? buffer.length,
          originalFilename: fileName,
          mimeType,
          category: 'report_export',
          ownerUserId,
          relatedEntityType: 'report_export',
          relatedEntityId: exportId,
        })
        .returning({ id: mediaAssets.id });

      return asset?.id ?? null;
    } catch (err) {
      getLogger().warn({ err, exportId }, 'Cloudinary report upload failed; using local cache fallback');
    }
  }

  return null;
}

/**
 * Tells whether the user may open the report an export came from. Holding reports.history.view shows that
 * exports exist; it does not replace the permissions of the report itself.
 */
async function createReportAccessCheck(auth: AuthContext) {
  const context = await getUserContextIds(auth);
  return (report: typeof reportDefinitions.$inferSelect): boolean =>
    canAccessReportDefinition(
      auth,
      {
        ...report,
        requiredPermissions: Array.isArray(report.requiredPermissions)
          ? (report.requiredPermissions as string[])
          : [],
      },
      { ...context, reportId: report.id },
    );
}

async function mapExportRow(exportId: string): Promise<ReportExportItem> {
  const db = getDb();
  const [row] = await db
    .select({
      exp: reportExports,
      repCode: reportDefinitions.code,
      repName: reportDefinitions.name,
      userName: users.fullName,
    })
    .from(reportExports)
    .innerJoin(reportDefinitions, eq(reportExports.reportId, reportDefinitions.id))
    .leftJoin(users, eq(reportExports.requestedByUserId, users.id))
    .where(eq(reportExports.id, exportId))
    .limit(1);

  if (!row) throw new NotFoundError('Report export record not found');

  return {
    id: row.exp.id,
    executionId: row.exp.executionId,
    reportId: row.exp.reportId,
    reportCode: row.repCode,
    reportName: row.repName,
    requestedByUserId: row.exp.requestedByUserId,
    requestedByName: row.userName ?? null,
    exportFormat: row.exp.exportFormat,
    exportScope: row.exp.exportScope,
    fileName: row.exp.fileName,
    fileSizeBytes: row.exp.fileSizeBytes,
    mediaAssetId: row.exp.mediaAssetId,
    status: row.exp.status,
    failureReason: row.exp.failureReason,
    downloadCount: row.exp.downloadCount,
    lastDownloadedAt: row.exp.lastDownloadedAt ? row.exp.lastDownloadedAt.toISOString() : null,
    expiresAt: row.exp.expiresAt ? row.exp.expiresAt.toISOString() : null,
    createdAt: row.exp.createdAt.toISOString(),
  };
}

export const reportExportService = {
  async requestExport(
    reportIdOrCode: string,
    input: ReportExportRequestInput,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<ReportExportItem> {
    const security = await buildReportSecurityContext(auth);
    if (!security.canExportFormat(input.exportFormat)) {
      throw new ForbiddenError(`Missing export permission for format: ${input.exportFormat.toUpperCase()}`);
    }

    if (
      input.exportScope === 'selected_rows' &&
      (!input.executeInput?.selectedIds || input.executeInput.selectedIds.length === 0)
    ) {
      throw new BadRequestError('Please select at least one row before exporting selected rows.');
    }

    const branding = await getReportBrandingContext();
    const baseInput: ReportExecuteInput = input.executeInput ?? {
      page: 1,
      pageSize: 25,
      sortOrder: 'desc',
    };

    const execInput: ReportExecuteInput =
      input.exportScope === 'full'
        ? { page: 1, pageSize: 25, sortOrder: baseInput.sortOrder ?? 'desc' }
        : baseInput;

    const skipPagination = input.exportScope !== 'current_page';
    const respectSelectedIds = input.exportScope === 'selected_rows';

    const result = await reportExecutorService.executeReport(
      reportIdOrCode,
      execInput,
      auth,
      auditMeta,
      { skipPagination, respectSelectedIds },
    );

    await reportShareService.assertShareAllowsExport(result.report.id, auth);

    if (result.rows.length > branding.settings.maxExportRows) {
      result.rows = result.rows.slice(0, branding.settings.maxExportRows);
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const prefix = sanitizeSegment(branding.settings.fileNamePrefix || 'revotek');
    const slug = sanitizeSegment(result.report.code);
    const fileName = `${prefix}_${slug}_${dateStamp}.${input.exportFormat}`;
    const expiresAt = new Date(Date.now() + branding.settings.retentionDays * 86_400_000);
    const appliedFiltersText =
      input.exportScope === 'full'
        ? 'Complete Report (All Records)'
        : describeAppliedFilters(execInput.globalFilters, execInput.search);

    const db = getDb();
    const shouldBackground =
      input.background || result.rows.length > branding.settings.syncExportMaxRows;

    const [created] = await db
      .insert(reportExports)
      .values({
        executionId: result.executionId,
        reportId: result.report.id,
        requestedByUserId: auth.user.id,
        exportFormat: input.exportFormat,
        exportScope: input.exportScope,
        fileName,
        status: shouldBackground ? 'pending' : 'processing',
        expiresAt,
      })
      .returning();

    const exportId = created!.id;

    const finalizeJob = async () => {
      try {
        await db
          .update(reportExports)
          .set({ status: 'processing' })
          .where(eq(reportExports.id, exportId));

        const { buffer, mimeType } = await renderReportArtifactBuffer({
          result,
          format: input.exportFormat,
          executedByName: auth.user.fullName,
          appliedFiltersText,
        });

        const mediaAssetId = await storeExportArtifact({
          exportId,
          fileName,
          mimeType,
          format: input.exportFormat,
          buffer,
          ownerUserId: auth.user.id,
        });

        await db
          .update(reportExports)
          .set({
            status: 'completed',
            fileSizeBytes: buffer.length,
            mediaAssetId,
          })
          .where(eq(reportExports.id, exportId));

        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'reports.export',
          entityType: 'report_export',
          entityId: exportId,
          ipAddress: auditMeta.ipAddress,
          requestId: auditMeta.requestId,
          afterData: {
            reportCode: result.report.code,
            format: input.exportFormat,
            scope: input.exportScope,
            rowCount: result.rows.length,
            fileSizeBytes: buffer.length,
          },
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Export generation failed';
        await db
          .update(reportExports)
          .set({
            status: 'failed',
            failureReason: reason.slice(0, 1000),
          })
          .where(eq(reportExports.id, exportId));
      }
    };

    if (shouldBackground) {
      setImmediate(() => {
        void finalizeJob();
      });
      return mapExportRow(exportId);
    }

    await finalizeJob();
    return mapExportRow(exportId);
  },

  async getExportStatus(exportId: string, auth: AuthContext): Promise<ReportExportItem> {
    const item = await mapExportRow(exportId);
    const superAdmin = isSuperAdminAuth(auth);
    const perms = new Set(auth.permissions);
    if (!superAdmin && !perms.has('reports.history.view') && item.requestedByUserId !== auth.user.id) {
      throw new ForbiddenError('You do not have permission to view this export job.');
    }
    if (!superAdmin) {
      const [report] = await getDb()
        .select()
        .from(reportDefinitions)
        .where(eq(reportDefinitions.id, item.reportId))
        .limit(1);
      if (!report || !(await createReportAccessCheck(auth))(report)) {
        throw new ForbiddenError('You do not have permission to view this export job.');
      }
    }
    return item;
  },

  async downloadExport(
    exportId: string,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
    const db = getDb();
    const item = await this.getExportStatus(exportId, auth);

    // The file holds the rows its requester was allowed to see, which can be more than this user's own.
    if (item.requestedByUserId !== auth.user.id && !isSuperAdminAuth(auth)) {
      throw new ForbiddenError('Only the person who created this export can download it. Run the report to get your own copy.');
    }

    if (item.status !== 'completed') {
      throw new BadRequestError(`Export job is currently '${item.status}' and not ready for download.`);
    }

    const localPath = path.join(LOCAL_EXPORT_DIR, `${exportId}.${item.exportFormat}`);
    let buffer: Buffer | null = null;
    try {
      buffer = await fs.readFile(localPath);
    } catch {
      buffer = null;
    }

    if (!buffer && item.mediaAssetId) {
      const [asset] = await db
        .select()
        .from(mediaAssets)
        .where(eq(mediaAssets.id, item.mediaAssetId))
        .limit(1);
      if (asset?.publicId && getEnv().CLOUDINARY_CLOUD_NAME) {
        const url = cloudinary.url(asset.publicId, {
          resource_type: 'raw',
          type: 'authenticated',
          sign_url: true,
        });
        const resp = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (resp.ok) {
          buffer = Buffer.from(await resp.arrayBuffer());
        }
      }
    }

    if (!buffer) {
      throw new NotFoundError('Export file is missing or expired. Please re-run the export.');
    }

    await db
      .update(reportExports)
      .set({
        downloadCount: sql`${reportExports.downloadCount} + 1`,
        lastDownloadedAt: new Date(),
      })
      .where(eq(reportExports.id, exportId));

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.export.download',
      entityType: 'report_export',
      entityId: exportId,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
      afterData: { fileName: item.fileName, format: item.exportFormat },
    });

    return {
      buffer,
      fileName: item.fileName,
      mimeType: MIME_BY_FORMAT[item.exportFormat],
    };
  },

  async listExports(
    auth: AuthContext,
    page = 1,
    pageSize = 25,
  ): Promise<{
    items: ReportExportItem[];
    pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  }> {
    const db = getDb();
    const superAdmin = isSuperAdminAuth(auth);
    const perms = new Set(auth.permissions);
    const canSeeAll = superAdmin || perms.has('reports.history.view');

    const whereCond = canSeeAll ? undefined : eq(reportExports.requestedByUserId, auth.user.id);

    const allRows = await db
      .select({
        exp: reportExports,
        report: reportDefinitions,
        userName: users.fullName,
      })
      .from(reportExports)
      .innerJoin(reportDefinitions, eq(reportExports.reportId, reportDefinitions.id))
      .leftJoin(users, eq(reportExports.requestedByUserId, users.id))
      .where(whereCond)
      .orderBy(desc(reportExports.createdAt));
    const canOpenReport = superAdmin ? () => true : await createReportAccessCheck(auth);
    const rows = allRows.filter((r) => canOpenReport(r.report));

    const totalItems = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const sliced = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    return {
      items: sliced.map((r) => ({
        id: r.exp.id,
        executionId: r.exp.executionId,
        reportId: r.exp.reportId,
        reportCode: r.report.code,
        reportName: r.report.name,
        requestedByUserId: r.exp.requestedByUserId,
        requestedByName: r.userName ?? null,
        exportFormat: r.exp.exportFormat,
        exportScope: r.exp.exportScope,
        fileName: r.exp.fileName,
        fileSizeBytes: r.exp.fileSizeBytes,
        mediaAssetId: r.exp.mediaAssetId,
        status: r.exp.status,
        failureReason: r.exp.failureReason,
        downloadCount: r.exp.downloadCount,
        lastDownloadedAt: r.exp.lastDownloadedAt ? r.exp.lastDownloadedAt.toISOString() : null,
        expiresAt: r.exp.expiresAt ? r.exp.expiresAt.toISOString() : null,
        createdAt: r.exp.createdAt.toISOString(),
      })),
      pagination: { page: safePage, pageSize, totalItems, totalPages },
    };
  },

  async listExecutions(
    auth: AuthContext,
    page = 1,
    pageSize = 25,
  ): Promise<{
    items: ReportExecutionItem[];
    pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
  }> {
    const db = getDb();
    const superAdmin = isSuperAdminAuth(auth);
    const perms = new Set(auth.permissions);
    const canSeeAll = superAdmin || perms.has('reports.history.view');

    const whereCond = canSeeAll ? undefined : eq(reportExecutions.executedByUserId, auth.user.id);

    const rows = await db
      .select({
        exec: reportExecutions,
        repCode: reportDefinitions.code,
        repName: reportDefinitions.name,
        category: reportDefinitions.category,
        userName: users.fullName,
      })
      .from(reportExecutions)
      .innerJoin(reportDefinitions, eq(reportExecutions.reportId, reportDefinitions.id))
      .leftJoin(users, eq(reportExecutions.executedByUserId, users.id))
      .where(whereCond)
      .orderBy(desc(reportExecutions.createdAt));

    const totalItems = rows.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const safePage = Math.min(page, totalPages);
    const sliced = rows.slice((safePage - 1) * pageSize, safePage * pageSize);

    return {
      items: sliced.map((r) => ({
        id: r.exec.id,
        reportId: r.exec.reportId,
        reportCode: r.repCode,
        reportName: r.repName,
        category: r.category,
        scheduleId: r.exec.scheduleId,
        triggerType: r.exec.triggerType as ReportExecutionItem['triggerType'],
        executedByUserId: r.exec.executedByUserId,
        executedByName: r.userName ?? null,
        appliedFilters: (r.exec.appliedFiltersJson ?? {}) as Record<string, unknown>,
        status: r.exec.status,
        recordCount: r.exec.recordCount,
        durationMs: r.exec.durationMs,
        errorMessage: r.exec.errorMessage,
        startedAt: r.exec.startedAt.toISOString(),
        completedAt: r.exec.completedAt ? r.exec.completedAt.toISOString() : null,
        createdAt: r.exec.createdAt.toISOString(),
      })),
      pagination: { page: safePage, pageSize, totalItems, totalPages },
    };
  },
};
