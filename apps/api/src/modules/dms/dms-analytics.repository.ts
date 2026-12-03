import PDFDocument from 'pdfkit';
import {
  desc,
  inArray,
  isNull,
  sql,
} from 'drizzle-orm';
import type {
  DmsDashboardResponse,
  DmsReportQuery,
  DmsReportResponse,
  DmsStorageOrphanItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customerDocuments,
  departments,
  dmsActivityLogs,
  dmsCategories,
  dmsDocuments,
  dmsDocumentVersions,
  employeeDocuments,
  mediaAssets,
  taskAttachments,
} from '../../db/schema/index.js';
import { dmsRepository } from './dms.repository.js';
import { evaluateDmsCapabilities, loadDmsGrantOverlayForDocuments, type DmsAccessScope } from './dms.scope.js';
import { ensureDmsDefaultsSeeded, getDmsSettingsRecord } from './dms-seed.helper.js';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const dmsAnalyticsRepository = {
  async getDmsDashboard(scope: DmsAccessScope): Promise<DmsDashboardResponse> {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const settings = await getDmsSettingsRecord();

    const [rawDocs, cats, depts, actRows, mediaAgg] = await Promise.all([
      db.select().from(dmsDocuments).where(isNull(dmsDocuments.deletedAt)).orderBy(desc(dmsDocuments.updatedAt)),
      db.select().from(dmsCategories),
      db.select().from(departments),
      db.select().from(dmsActivityLogs).orderBy(desc(dmsActivityLogs.createdAt)).limit(25),
      db
        .select({
          totalBytes: sql<number>`COALESCE(SUM(${mediaAssets.bytes}), 0)::bigint`,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(mediaAssets)
        .where(isNull(mediaAssets.deletedAt)),
    ]);

    const overlayMap = await loadDmsGrantOverlayForDocuments(
      scope,
      rawDocs.map((r) => r.id),
    );

    const visibleRaw = rawDocs.filter((r) =>
      evaluateDmsCapabilities(
        scope,
        {
          id: r.id,
          relatedModule: r.relatedModule,
          customerId: r.customerId ?? null,
          employeeId: r.employeeId ?? null,
          departmentId: r.departmentId ?? null,
          uploadedByUserId: r.uploadedByUserId ?? null,
          createdBy: r.createdBy ?? null,
          isConfidential: r.isConfidential,
          legalHold: r.legalHold,
          status: r.status,
        },
        overlayMap.get(r.id),
      ).canView,
    );

    const docs = await dmsRepository.hydrateDocuments(visibleRaw, scope.userId);
    const today = new Date().toISOString().slice(0, 10);
    const thirtyOut = addDaysIso(30);

    const catMap = new Map(cats.map((c) => [c.id, c.name]));
    const deptMap = new Map(depts.map((d) => [d.id, d.name]));
    const visibleDocMap = new Map(docs.map((d) => [d.id, d]));

    const catAgg = new Map<string, { categoryId: string; categoryName: string; count: number; bytes: number }>();
    const deptAgg = new Map<string, number>();

    let dmsBytes = 0;
    for (const d of docs) {
      dmsBytes += d.fileSizeBytes;
      const existingCat = catAgg.get(d.categoryId) ?? {
        categoryId: d.categoryId,
        categoryName: catMap.get(d.categoryId) ?? d.categoryName,
        count: 0,
        bytes: 0,
      };
      existingCat.count += 1;
      existingCat.bytes += d.fileSizeBytes;
      catAgg.set(d.categoryId, existingCat);

      const deptName = d.departmentId ? deptMap.get(d.departmentId) ?? 'Unassigned' : 'Company-Wide';
      deptAgg.set(deptName, (deptAgg.get(deptName) ?? 0) + 1);
    }

    const totalStorageBytes = Number(mediaAgg[0]?.totalBytes ?? 0);
    const mediaAssetCount = Number(mediaAgg[0]?.count ?? 0);

    return {
      summary: {
        totalDocuments: docs.length,
        approvedDocuments: docs.filter((d) => d.status === 'approved').length,
        pendingApproval: docs.filter((d) => d.status === 'pending_approval').length,
        rejectedDocuments: docs.filter((d) => d.status === 'rejected').length,
        expiringDocuments: docs.filter((d) => d.expiryDate && d.expiryDate >= today && d.expiryDate <= thirtyOut && d.status !== 'archived').length,
        expiredDocuments: docs.filter((d) => d.expiryDate && d.expiryDate < today && d.status !== 'archived').length,
        archivedDocuments: docs.filter((d) => d.status === 'archived').length,
        totalStorageBytes,
      },
      recentlyUploaded: [...docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 6),
      recentlyUpdated: docs.slice(0, 6),
      pendingApprovalList: docs.filter((d) => d.status === 'pending_approval').slice(0, 6),
      expiringSoonList: docs
        .filter((d) => d.expiryDate && d.expiryDate >= today && d.expiryDate <= thirtyOut && d.status !== 'archived')
        .sort((a, b) => (a.expiryDate ?? '').localeCompare(b.expiryDate ?? ''))
        .slice(0, 6),
      myRecentDocuments: docs.filter((d) => d.uploadedByUserId === scope.userId).slice(0, 6),
      categoryDistribution: Array.from(catAgg.values()).sort((a, b) => b.count - a.count),
      departmentDistribution: Array.from(deptAgg.entries()).map(([departmentName, count]) => ({
        departmentName,
        count,
      })),
      storageOverview: {
        usedBytes: totalStorageBytes,
        quotaBytes: settings.storageWarningQuotaMb * 1024 * 1024,
        mediaAssetCount,
        dmsBytes,
        commercialAndOtherBytes: Math.max(0, totalStorageBytes - dmsBytes),
      },
      recentActivity: actRows
        .filter((a) => visibleDocMap.has(a.documentId) || scope.isFullDmsAdmin)
        .slice(0, 12)
        .map((a) => {
          const doc = visibleDocMap.get(a.documentId);
          return {
            id: a.id,
            documentId: a.documentId,
            documentNumber: doc?.documentNumber ?? null,
            documentTitle: doc?.title ?? null,
            versionId: a.versionId ?? null,
            action: a.action,
            actorUserId: a.actorUserId ?? null,
            actorName: a.actorName ?? null,
            ipAddress: a.ipAddress ?? null,
            remarks: a.remarks ?? null,
            createdAt: a.createdAt.toISOString(),
          };
        }),
    };
  },

  async listOrphanMediaAssets(): Promise<DmsStorageOrphanItem[]> {
    const db = getDb();
    const [allAssets, dmsCurrRefs, dmsVerRefs, empRefs, custRefs, taskRefs] = await Promise.all([
      db.select().from(mediaAssets).where(isNull(mediaAssets.deletedAt)).orderBy(desc(mediaAssets.createdAt)),
      db.select({ id: dmsDocuments.currentMediaAssetId }).from(dmsDocuments).where(isNull(dmsDocuments.deletedAt)),
      db.select({ id: dmsDocumentVersions.mediaAssetId }).from(dmsDocumentVersions),
      db.select({ id: employeeDocuments.mediaAssetId }).from(employeeDocuments).where(isNull(employeeDocuments.deletedAt)),
      db.select({ id: customerDocuments.mediaAssetId }).from(customerDocuments),
      db.select({ id: taskAttachments.mediaAssetId }).from(taskAttachments),
    ]);

    const used = new Set<string>(
      [
        ...dmsCurrRefs.map((x) => x.id),
        ...dmsVerRefs.map((x) => x.id),
        ...empRefs.map((x) => x.id),
        ...custRefs.map((x) => x.id),
        ...taskRefs.map((x) => x.id),
      ].filter((x): x is string => Boolean(x)),
    );

    const cutoff = Date.now() - 24 * 3600 * 1000;
    return allAssets
      .filter(
        (a) =>
          !used.has(a.id) &&
          a.relatedEntityType === 'dms_upload' &&
          a.createdAt.getTime() < cutoff,
      )
      .map((a) => ({
        mediaAssetId: a.id,
        publicId: a.publicId,
        originalFilename: a.originalFilename,
        category: a.category,
        bytes: a.bytes,
        createdAt: a.createdAt.toISOString(),
      }));
  },

  async cleanupOrphanMediaAssets(): Promise<{ cleanedCount: number; freedBytes: number }> {
    const orphans = await this.listOrphanMediaAssets();
    if (orphans.length === 0) return { cleanedCount: 0, freedBytes: 0 };
    const db = getDb();
    await db
      .update(mediaAssets)
      .set({ deletedAt: new Date() })
      .where(inArray(mediaAssets.id, orphans.map((o) => o.mediaAssetId)));
    return {
      cleanedCount: orphans.length,
      freedBytes: orphans.reduce((s, o) => s + o.bytes, 0),
    };
  },

  async generateDmsReport(query: DmsReportQuery, scope: DmsAccessScope): Promise<DmsReportResponse> {
    const list = await dmsRepository.listDocuments(
      {
        page: 1,
        pageSize: 500,
        sortOrder: 'desc',
        quickView: 'all',
        relatedModule: 'all',
        archived: 'all',
        expiryStatus: 'all',
        categoryId: query.categoryId || undefined,
        employeeId: query.employeeId || undefined,
        customerId: query.customerId || undefined,
        status: query.status,
        uploadFrom: query.fromDate || undefined,
        uploadTo: query.toDate || undefined,
      },
      scope,
    );

    const docs = list.items;
    const today = new Date().toISOString().slice(0, 10);

    switch (query.reportType) {
      case 'category_wise': {
        const grouped = new Map<string, { category: string; count: number; approved: number; pending: number; bytes: number }>();
        for (const d of docs) {
          const curr = grouped.get(d.categoryName) ?? { category: d.categoryName, count: 0, approved: 0, pending: 0, bytes: 0 };
          curr.count += 1;
          if (d.status === 'approved') curr.approved += 1;
          if (d.status === 'pending_approval') curr.pending += 1;
          curr.bytes += d.fileSizeBytes;
          grouped.set(d.categoryName, curr);
        }
        return {
          reportType: query.reportType,
          title: 'Category-Wise Document Report',
          description: 'Document volume, approval backlog, and storage allocation grouped by category.',
          columns: [
            { key: 'category', header: 'Category' },
            { key: 'count', header: 'Documents' },
            { key: 'approved', header: 'Approved' },
            { key: 'pending', header: 'Pending' },
            { key: 'sizeMb', header: 'Storage (MB)' },
          ],
          rows: Array.from(grouped.values()).map((g) => ({
            category: g.category,
            count: g.count,
            approved: g.approved,
            pending: g.pending,
            sizeMb: Number((g.bytes / (1024 * 1024)).toFixed(2)),
          })),
          summary: [{ label: 'Total Categories', value: String(grouped.size) }, { label: 'Total Documents', value: String(docs.length) }],
        };
      }
      case 'employee_wise': {
        const empDocs = docs.filter((d) => d.employeeId);
        return {
          reportType: query.reportType,
          title: 'Employee-Wise Document Report',
          description: 'Controlled DMS documents linked to employee records with expiry & status.',
          columns: [
            { key: 'employeeName', header: 'Employee' },
            { key: 'documentNumber', header: 'Document #' },
            { key: 'title', header: 'Title' },
            { key: 'documentType', header: 'Type' },
            { key: 'expiryDate', header: 'Expiry Date' },
            { key: 'status', header: 'Status' },
          ],
          rows: empDocs.map((d) => ({
            employeeName: d.employeeName ?? '—',
            documentNumber: d.documentNumber,
            title: d.title,
            documentType: d.documentType,
            expiryDate: d.expiryDate ?? 'No Expiry',
            status: d.status,
          })),
          summary: [{ label: 'Employee Linked Docs', value: String(empDocs.length) }],
        };
      }
      case 'customer_wise': {
        const custDocs = docs.filter((d) => d.customerId);
        return {
          reportType: query.reportType,
          title: 'Customer-Wise Document Report',
          description: 'Documents linked to Customers, Sites, Elevators, and AMC Contracts.',
          columns: [
            { key: 'customerName', header: 'Customer' },
            { key: 'documentNumber', header: 'Document #' },
            { key: 'title', header: 'Title' },
            { key: 'relatedModule', header: 'Module' },
            { key: 'expiryDate', header: 'Expiry Date' },
            { key: 'status', header: 'Status' },
          ],
          rows: custDocs.map((d) => ({
            customerName: d.customerName ?? '—',
            documentNumber: d.documentNumber,
            title: d.title,
            relatedModule: d.relatedModule,
            expiryDate: d.expiryDate ?? 'No Expiry',
            status: d.status,
          })),
          summary: [{ label: 'Customer Linked Docs', value: String(custDocs.length) }],
        };
      }
      case 'expiry_report': {
        const expDocs = docs.filter((d) => d.expiryDate);
        return {
          reportType: query.reportType,
          title: 'Document Expiry & Renewal Report',
          description: 'All tracked documents with expiry dates sorted by urgency.',
          columns: [
            { key: 'documentNumber', header: 'Document #' },
            { key: 'title', header: 'Title' },
            { key: 'categoryName', header: 'Category' },
            { key: 'expiryDate', header: 'Expiry Date' },
            { key: 'state', header: 'Expiry State' },
          ],
          rows: expDocs.map((d) => ({
            documentNumber: d.documentNumber,
            title: d.title,
            categoryName: d.categoryName,
            expiryDate: d.expiryDate!,
            state: d.expiryDate! < today ? 'Expired' : 'Expiring / Active',
          })),
          summary: [
            { label: 'Expired', value: String(expDocs.filter((d) => d.expiryDate! < today).length) },
            { label: 'With Expiry Date', value: String(expDocs.length) },
          ],
        };
      }
      case 'approval_report':
        return {
          reportType: query.reportType,
          title: 'Document Approval Workflow Report',
          description: 'Approval status breakdown across uploaded documents.',
          columns: [
            { key: 'documentNumber', header: 'Document #' },
            { key: 'title', header: 'Title' },
            { key: 'uploadedByName', header: 'Uploaded By' },
            { key: 'status', header: 'Approval Status' },
            { key: 'approvedByName', header: 'Approved By' },
            { key: 'approvedAt', header: 'Approved At' },
          ],
          rows: docs.map((d) => ({
            documentNumber: d.documentNumber,
            title: d.title,
            uploadedByName: d.uploadedByName ?? '—',
            status: d.status,
            approvedByName: d.approvedByName ?? '—',
            approvedAt: d.approvedAt ? d.approvedAt.slice(0, 10) : '—',
          })),
          summary: [
            { label: 'Approved', value: String(docs.filter((d) => d.status === 'approved').length) },
            { label: 'Pending', value: String(docs.filter((d) => d.status === 'pending_approval').length) },
            { label: 'Rejected', value: String(docs.filter((d) => d.status === 'rejected').length) },
          ],
        };
      case 'storage_report': {
        const byType = new Map<string, { ext: string; count: number; bytes: number }>();
        for (const d of docs) {
          const ext = d.fileExtension.toUpperCase();
          const cur = byType.get(ext) ?? { ext, count: 0, bytes: 0 };
          cur.count += 1;
          cur.bytes += d.fileSizeBytes;
          byType.set(ext, cur);
        }
        const totalBytes = docs.reduce((s, d) => s + d.fileSizeBytes, 0);
        return {
          reportType: query.reportType,
          title: 'Document Storage Usage Report',
          description: 'Cloudinary storage breakdown by file format.',
          columns: [
            { key: 'ext', header: 'File Type' },
            { key: 'count', header: 'Files' },
            { key: 'sizeMb', header: 'Total Size (MB)' },
          ],
          rows: Array.from(byType.values()).map((b) => ({
            ext: b.ext,
            count: b.count,
            sizeMb: Number((b.bytes / (1024 * 1024)).toFixed(2)),
          })),
          summary: [
            { label: 'Total Files', value: String(docs.length) },
            { label: 'Total Size (MB)', value: (totalBytes / (1024 * 1024)).toFixed(2) },
          ],
        };
      }
      default:
        return {
          reportType: 'document_register',
          title: 'Master Document Register',
          description: 'Complete index of authorized Enterprise DMS documents.',
          columns: [
            { key: 'documentNumber', header: 'Doc ID' },
            { key: 'title', header: 'Title' },
            { key: 'categoryName', header: 'Category' },
            { key: 'relatedModule', header: 'Module' },
            { key: 'fileExtension', header: 'Type' },
            { key: 'status', header: 'Status' },
            { key: 'expiryDate', header: 'Expiry' },
          ],
          rows: docs.map((d) => ({
            documentNumber: d.documentNumber,
            title: d.title,
            categoryName: d.categoryName,
            relatedModule: d.relatedModule,
            fileExtension: d.fileExtension.toUpperCase(),
            status: d.status,
            expiryDate: d.expiryDate ?? '—',
          })),
          summary: [{ label: 'Registered Documents', value: String(docs.length) }],
        };
    }
  },

  async renderReportPdf(report: DmsReportResponse): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
      const chunks: Buffer[] = [];
      pdf.on('data', (c: Buffer) => chunks.push(c));
      pdf.on('end', () => resolve(Buffer.concat(chunks)));
      pdf.on('error', reject);

      pdf.fillColor('#0F2744').fontSize(16).font('Helvetica-Bold').text('REVOTEK ELEVATORS ERP — DOCUMENT MANAGEMENT');
      pdf.fillColor('#111827').fontSize(13).text(report.title);
      pdf.fillColor('#64748B').fontSize(9).font('Helvetica').text(`${report.description}  |  Generated: ${new Date().toISOString().slice(0, 10)}`);
      pdf.moveDown(0.5);

      const summaryLine = report.summary.map((s) => `${s.label}: ${s.value}`).join('   •   ');
      if (summaryLine) {
        pdf.fillColor('#0F2744').fontSize(9).font('Helvetica-Bold').text(summaryLine);
      }
      pdf.moveDown(0.7);

      const cols = report.columns;
      const colW = Math.floor((pdf.page.width - 72) / Math.max(1, cols.length));
      let y = pdf.y;

      pdf.rect(36, y, pdf.page.width - 72, 20).fill('#0F2744');
      pdf.fillColor('#FFFFFF').fontSize(8).font('Helvetica-Bold');
      cols.forEach((c, idx) => {
        pdf.text(c.header, 40 + idx * colW, y + 6, { width: colW - 8, ellipsis: true });
      });
      y += 24;

      pdf.font('Helvetica').fontSize(8).fillColor('#111827');
      for (const row of report.rows.slice(0, 120)) {
        if (y > pdf.page.height - 50) {
          pdf.addPage();
          y = 36;
        }
        cols.forEach((c, idx) => {
          const val = String(row[c.key] ?? '—');
          pdf.text(val, 40 + idx * colW, y, { width: colW - 8, ellipsis: true });
        });
        y += 16;
      }

      pdf.end();
    });
  },
};
