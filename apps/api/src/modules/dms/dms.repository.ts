import path from 'node:path';
import {
  and,
  desc,
  eq,
  inArray,
  isNull,
  sql,
} from 'drizzle-orm';
import type {
  CreateDmsDocumentInput,
  DmsDocumentDetailBundle,
  DmsDocumentItem,
  DmsRelatedModule,
  DmsVersionItem,
  ListDmsDocumentsQuery,
  UpdateDmsDocumentInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  commercialDocuments,
  customers,
  departments,
  dmsActivityLogs,
  dmsCategories,
  dmsDocumentApprovals,
  dmsDocumentFavorites,
  dmsDocumentPermissions,
  dmsDocuments,
  dmsDocumentShares,
  dmsDocumentVersions,
  dmsFolders,
  elevators,
  employees,
  mediaAssets,
  sites,
  users,
} from '../../db/schema/index.js';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import {
  assertCanAccessDmsDocument,
  evaluateDmsCapabilities,
  loadDmsGrantOverlayForDocuments,
  type DmsAccessScope,
} from './dms.scope.js';
import { ensureDmsDefaultsSeeded, getDmsSettingsRecord } from './dms-seed.helper.js';

function addDaysIso(baseDateStr: string | null, days: number): string {
  const base = baseDateStr ? new Date(baseDateStr) : new Date();
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

function getExtFromName(filename: string): string {
  return path.extname(filename).replace(/^\./, '').toLowerCase() || 'bin';
}

export const dmsRepository = {
  async hydrateDocuments(
    rows: Array<typeof dmsDocuments.$inferSelect>,
    userId?: string,
  ): Promise<DmsDocumentItem[]> {
    if (rows.length === 0) return [];
    const db = getDb();

    const catIds = Array.from(
      new Set(
        rows.flatMap((r) => [r.categoryId, r.subcategoryId].filter((x): x is string => Boolean(x))),
      ),
    );
    const folderIds = Array.from(new Set(rows.map((r) => r.folderId).filter((x): x is string => Boolean(x))));
    const customerIds = Array.from(new Set(rows.map((r) => r.customerId).filter((x): x is string => Boolean(x))));
    const employeeIds = Array.from(new Set(rows.map((r) => r.employeeId).filter((x): x is string => Boolean(x))));
    const siteIds = Array.from(new Set(rows.map((r) => r.siteId).filter((x): x is string => Boolean(x))));
    const elevatorIds = Array.from(new Set(rows.map((r) => r.elevatorId).filter((x): x is string => Boolean(x))));
    const amcIds = Array.from(new Set(rows.map((r) => r.amcContractId).filter((x): x is string => Boolean(x))));
    const commDocIds = Array.from(
      new Set(rows.map((r) => r.commercialDocumentId).filter((x): x is string => Boolean(x))),
    );
    const deptIds = Array.from(new Set(rows.map((r) => r.departmentId).filter((x): x is string => Boolean(x))));
    const userIds = Array.from(
      new Set(
        rows.flatMap((r) => [r.uploadedByUserId, r.approvedByUserId].filter((x): x is string => Boolean(x))),
      ),
    );
    const docIds = rows.map((r) => r.id);

    const [
      catRows,
      folderRows,
      custRows,
      empRows,
      siteRows,
      elvRows,
      amcRows,
      commRows,
      deptRows,
      userRows,
      favRows,
    ] = await Promise.all([
      catIds.length ? db.select().from(dmsCategories).where(inArray(dmsCategories.id, catIds)) : [],
      folderIds.length ? db.select().from(dmsFolders).where(inArray(dmsFolders.id, folderIds)) : [],
      customerIds.length ? db.select({ id: customers.id, name: customers.companyName, code: customers.customerCode }).from(customers).where(inArray(customers.id, customerIds)) : [],
      employeeIds.length ? db.select({ id: employees.id, name: employees.fullName, code: employees.employeeCode }).from(employees).where(inArray(employees.id, employeeIds)) : [],
      siteIds.length ? db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites).where(inArray(sites.id, siteIds)) : [],
      elevatorIds.length ? db.select({ id: elevators.id, name: elevators.elevatorName, code: elevators.elevatorCode }).from(elevators).where(inArray(elevators.id, elevatorIds)) : [],
      amcIds.length ? db.select({ id: amcContracts.id, num: amcContracts.contractNumber }).from(amcContracts).where(inArray(amcContracts.id, amcIds)) : [],
      commDocIds.length ? db.select({ id: commercialDocuments.id, num: commercialDocuments.documentNumber }).from(commercialDocuments).where(inArray(commercialDocuments.id, commDocIds)) : [],
      deptIds.length ? db.select({ id: departments.id, name: departments.name }).from(departments).where(inArray(departments.id, deptIds)) : [],
      userIds.length ? db.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, userIds)) : [],
      userId
        ? db
            .select({ documentId: dmsDocumentFavorites.documentId })
            .from(dmsDocumentFavorites)
            .where(
              and(
                inArray(dmsDocumentFavorites.documentId, docIds),
                eq(dmsDocumentFavorites.userId, userId),
              ),
            )
        : [],
    ]);

    const catMap = new Map(catRows.map((c) => [c.id, c]));
    const folderMap = new Map(folderRows.map((f) => [f.id, f]));
    const custMap = new Map(custRows.map((c) => [c.id, c]));
    const empMap = new Map(empRows.map((e) => [e.id, e]));
    const siteMap = new Map(siteRows.map((s) => [s.id, s]));
    const elvMap = new Map(elvRows.map((e) => [e.id, e]));
    const amcMap = new Map(amcRows.map((a) => [a.id, a]));
    const commMap = new Map(commRows.map((c) => [c.id, c]));
    const deptMap = new Map(deptRows.map((d) => [d.id, d]));
    const userMap = new Map(userRows.map((u) => [u.id, u.name]));
    const favSet = new Set(favRows.map((f) => f.documentId));

    const today = new Date().toISOString().slice(0, 10);

    return rows.map((r) => {
      const cat = catMap.get(r.categoryId);
      const subcat = r.subcategoryId ? catMap.get(r.subcategoryId) : undefined;
      const folder = r.folderId ? folderMap.get(r.folderId) : undefined;
      const cust = r.customerId ? custMap.get(r.customerId) : undefined;
      const emp = r.employeeId ? empMap.get(r.employeeId) : undefined;
      const site = r.siteId ? siteMap.get(r.siteId) : undefined;
      const elv = r.elevatorId ? elvMap.get(r.elevatorId) : undefined;
      const amc = r.amcContractId ? amcMap.get(r.amcContractId) : undefined;
      const comm = r.commercialDocumentId ? commMap.get(r.commercialDocumentId) : undefined;
      const dept = r.departmentId ? deptMap.get(r.departmentId) : undefined;

      const relatedRecordLabel =
        cust?.name ??
        emp?.name ??
        site?.name ??
        elv?.name ??
        amc?.num ??
        comm?.num ??
        null;

      const isExpired = Boolean(r.expiryDate && r.expiryDate < today);

      return {
        id: r.id,
        documentNumber: r.documentNumber,
        title: r.title,
        description: r.description ?? null,
        categoryId: r.categoryId,
        categoryName: cat?.name ?? 'General',
        categoryCode: cat?.code ?? 'DOC',
        subcategoryId: r.subcategoryId ?? null,
        subcategoryName: subcat?.name ?? null,
        folderId: r.folderId ?? null,
        folderName: folder?.name ?? null,
        documentType: r.documentType,
        relatedModule: r.relatedModule as DmsRelatedModule,
        relatedRecordId: r.relatedRecordId ?? null,
        relatedRecordLabel,
        customerId: r.customerId ?? null,
        customerName: cust?.name ?? null,
        employeeId: r.employeeId ?? null,
        employeeName: emp?.name ?? null,
        siteId: r.siteId ?? null,
        siteName: site?.name ?? null,
        elevatorId: r.elevatorId ?? null,
        elevatorName: elv ? `${elv.code} — ${elv.name}` : null,
        amcContractId: r.amcContractId ?? null,
        amcContractNumber: amc?.num ?? null,
        commercialDocumentId: r.commercialDocumentId ?? null,
        commercialDocumentNumber: comm?.num ?? null,
        departmentId: r.departmentId ?? null,
        departmentName: dept?.name ?? null,
        currentVersionId: r.currentVersionId ?? null,
        currentVersionNumber: r.currentVersionNumber,
        currentMediaAssetId: r.currentMediaAssetId,
        fileName: r.fileName,
        mimeType: r.mimeType,
        fileExtension: r.fileExtension,
        fileSizeBytes: r.fileSizeBytes,
        documentDate: r.documentDate ?? null,
        expiryDate: r.expiryDate ?? null,
        isExpired,
        tags: Array.isArray(r.tags) ? r.tags : [],
        remarks: r.remarks ?? null,
        status: r.status,
        isConfidential: r.isConfidential,
        legalHold: r.legalHold,
        retentionUntil: r.retentionUntil ?? null,
        isFavorite: favSet.has(r.id),
        uploadedByUserId: r.uploadedByUserId ?? null,
        uploadedByName: r.uploadedByUserId ? userMap.get(r.uploadedByUserId) ?? null : null,
        approvedByName: r.approvedByUserId ? userMap.get(r.approvedByUserId) ?? null : null,
        approvedAt: r.approvedAt ? r.approvedAt.toISOString() : null,
        archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
        archiveReason: r.archiveReason ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  },

  async listDocuments(
    query: ListDmsDocumentsQuery,
    scope: DmsAccessScope,
  ): Promise<{ items: DmsDocumentItem[]; totalItems: number }> {
    await ensureDmsDefaultsSeeded();
    const db = getDb();

    const rawRows = await db
      .select()
      .from(dmsDocuments)
      .where(isNull(dmsDocuments.deletedAt))
      .orderBy(desc(dmsDocuments.updatedAt));

    const overlayMap = await loadDmsGrantOverlayForDocuments(
      scope,
      rawRows.map((r) => r.id),
    );

    const accessible = rawRows.filter((r) => {
      const caps = evaluateDmsCapabilities(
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
      );
      return caps.canView;
    });

    const hydrated = await this.hydrateDocuments(accessible, scope.userId);
    const today = new Date().toISOString().slice(0, 10);
    const thirtyDaysOut = addDaysIso(today, 30);

    let sharedIds: Set<string> | null = null;
    if (query.quickView === 'shared') {
      sharedIds = new Set(
        Array.from(overlayMap.entries())
          .filter(([, g]) => g.canView)
          .map(([id]) => id),
      );
    }

    const filtered = hydrated.filter((item) => {
      // Quick view filters
      if (query.quickView === 'my' && item.uploadedByUserId !== scope.userId && item.employeeId !== scope.ownEmployeeId) {
        return false;
      }
      if (query.quickView === 'favorites' && !item.isFavorite) return false;
      if (query.quickView === 'shared' && (!sharedIds || !sharedIds.has(item.id))) return false;
      if (query.quickView === 'pending_approvals' && item.status !== 'pending_approval') return false;
      if (query.quickView === 'archived' && item.status !== 'archived' && !item.archivedAt) return false;
      if (query.quickView === 'expired' && (!item.expiryDate || item.expiryDate >= today)) return false;
      if (
        query.quickView === 'expiring' &&
        (!item.expiryDate || item.expiryDate < today || item.expiryDate > thirtyDaysOut)
      ) {
        return false;
      }

      // Archived filter
      const isArchived = item.status === 'archived' || Boolean(item.archivedAt);
      if (query.quickView !== 'archived') {
        if (query.archived === 'false' && isArchived) return false;
        if (query.archived === 'true' && !isArchived) return false;
      }

      if (query.categoryId && item.categoryId !== query.categoryId) return false;
      if (query.subcategoryId && item.subcategoryId !== query.subcategoryId) return false;
      if (query.folderId && item.folderId !== query.folderId) return false;
      if (query.relatedModule && query.relatedModule !== 'all' && item.relatedModule !== query.relatedModule) {
        return false;
      }
      if (query.customerId && item.customerId !== query.customerId) return false;
      if (query.employeeId && item.employeeId !== query.employeeId) return false;
      if (query.departmentId && item.departmentId !== query.departmentId) return false;
      if (query.siteId && item.siteId !== query.siteId) return false;
      if (query.elevatorId && item.elevatorId !== query.elevatorId) return false;
      if (query.amcContractId && item.amcContractId !== query.amcContractId) return false;
      if (query.uploadedByUserId && item.uploadedByUserId !== query.uploadedByUserId) return false;
      if (query.documentType && !item.documentType.toLowerCase().includes(query.documentType.toLowerCase())) {
        return false;
      }
      if (query.status && query.status !== 'all' && item.status !== query.status) return false;
      if (query.expiryStatus === 'expired' && (!item.expiryDate || item.expiryDate >= today)) return false;
      if (
        query.expiryStatus === 'expiring_soon' &&
        (!item.expiryDate || item.expiryDate < today || item.expiryDate > thirtyDaysOut)
      ) {
        return false;
      }
      if (query.expiryStatus === 'no_expiry' && item.expiryDate) return false;
      if (query.uploadFrom && item.createdAt.slice(0, 10) < query.uploadFrom) return false;
      if (query.uploadTo && item.createdAt.slice(0, 10) > query.uploadTo) return false;
      if (query.expiryFrom && (!item.expiryDate || item.expiryDate < query.expiryFrom)) return false;
      if (query.expiryTo && (!item.expiryDate || item.expiryDate > query.expiryTo)) return false;
      if (query.tag && !item.tags.some((t) => t.toLowerCase().includes(query.tag!.toLowerCase()))) return false;

      if (query.search) {
        const q = query.search.trim().toLowerCase();
        const haystack = [
          item.documentNumber,
          item.title,
          item.fileName,
          item.categoryName,
          item.documentType,
          item.customerName,
          item.employeeName,
          item.siteName,
          item.elevatorName,
          item.amcContractNumber,
          item.commercialDocumentNumber,
          item.uploadedByName,
          ...item.tags,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    // Dynamic sorting
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;
    const sorted = [...filtered].sort((a, b) => {
      switch (query.sortBy) {
        case 'documentNumber':
          return a.documentNumber.localeCompare(b.documentNumber) * sortDir;
        case 'title':
          return a.title.localeCompare(b.title) * sortDir;
        case 'expiryDate':
          return (a.expiryDate ?? '9999-12-31').localeCompare(b.expiryDate ?? '9999-12-31') * sortDir;
        case 'fileSizeBytes':
          return (a.fileSizeBytes - b.fileSizeBytes) * sortDir;
        case 'status':
          return a.status.localeCompare(b.status) * sortDir;
        default:
          return a.createdAt.localeCompare(b.createdAt) * sortDir;
      }
    });

    const offset = (query.page - 1) * query.pageSize;
    return {
      items: sorted.slice(offset, offset + query.pageSize),
      totalItems: sorted.length,
    };
  },

  async findRawById(docId: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(dmsDocuments)
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async getDocumentBundle(docId: string, scope: DmsAccessScope): Promise<DmsDocumentDetailBundle> {
    const raw = await this.findRawById(docId);
    if (!raw) throw new NotFoundError('Document not found');

    const overlayMap = await loadDmsGrantOverlayForDocuments(scope, [raw.id]);
    const caps = assertCanAccessDmsDocument(
      scope,
      {
        id: raw.id,
        relatedModule: raw.relatedModule,
        customerId: raw.customerId ?? null,
        employeeId: raw.employeeId ?? null,
        departmentId: raw.departmentId ?? null,
        uploadedByUserId: raw.uploadedByUserId ?? null,
        createdBy: raw.createdBy ?? null,
        isConfidential: raw.isConfidential,
        legalHold: raw.legalHold,
        status: raw.status,
      },
      'view',
      overlayMap.get(raw.id),
    );

    const db = getDb();
    const [hydrated] = await this.hydrateDocuments([raw], scope.userId);
    const [versionRows, approvalRows, permRows, shareRows, actRows] = await Promise.all([
      db
        .select()
        .from(dmsDocumentVersions)
        .where(eq(dmsDocumentVersions.documentId, docId))
        .orderBy(desc(dmsDocumentVersions.versionNumber)),
      db
        .select()
        .from(dmsDocumentApprovals)
        .where(eq(dmsDocumentApprovals.documentId, docId))
        .orderBy(desc(dmsDocumentApprovals.actedAt)),
      db
        .select()
        .from(dmsDocumentPermissions)
        .where(eq(dmsDocumentPermissions.documentId, docId))
        .orderBy(desc(dmsDocumentPermissions.createdAt)),
      db
        .select()
        .from(dmsDocumentShares)
        .where(eq(dmsDocumentShares.documentId, docId))
        .orderBy(desc(dmsDocumentShares.createdAt)),
      db
        .select()
        .from(dmsActivityLogs)
        .where(eq(dmsActivityLogs.documentId, docId))
        .orderBy(desc(dmsActivityLogs.createdAt))
        .limit(100),
    ]);

    const userIds = Array.from(
      new Set([
        ...versionRows.map((v) => v.uploadedByUserId),
        ...approvalRows.flatMap((a) => [a.assignedApproverUserId, a.actedByUserId]),
        ...shareRows.flatMap((s) => [s.recipientUserId, s.sharedByUserId]),
      ].filter((x): x is string => Boolean(x))),
    );
    const deptIds = Array.from(
      new Set(
        [
          ...shareRows.map((s) => s.recipientDepartmentId),
          ...permRows.filter((p) => p.granteeType === 'department').map((p) => p.granteeId),
        ].filter((x): x is string => Boolean(x)),
      ),
    );

    const [userRows, deptRows] = await Promise.all([
      userIds.length
        ? db.select({ id: users.id, name: users.fullName }).from(users).where(inArray(users.id, userIds))
        : [],
      deptIds.length
        ? db.select({ id: departments.id, name: departments.name }).from(departments).where(inArray(departments.id, deptIds))
        : [],
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u.name]));
    const deptMap = new Map(deptRows.map((d) => [d.id, d.name]));

    const versions: DmsVersionItem[] = versionRows.map((v) => ({
      id: v.id,
      documentId: v.documentId,
      versionNumber: v.versionNumber,
      versionLabel: v.versionLabel,
      mediaAssetId: v.mediaAssetId,
      fileName: v.fileName,
      mimeType: v.mimeType,
      fileExtension: v.fileExtension,
      fileSizeBytes: v.fileSizeBytes,
      sha256Hash: v.sha256Hash ?? null,
      changeDescription: v.changeDescription ?? null,
      versionStatus: v.versionStatus,
      isCurrent: v.isCurrent,
      restoredFromVersionId: v.restoredFromVersionId ?? null,
      uploadedByUserId: v.uploadedByUserId ?? null,
      uploadedByName: v.uploadedByUserId ? userMap.get(v.uploadedByUserId) ?? null : null,
      createdAt: v.createdAt.toISOString(),
    }));

    return {
      document: hydrated!,
      versions,
      approvals: approvalRows.map((a) => ({
        id: a.id,
        documentId: a.documentId,
        versionId: a.versionId ?? null,
        stepNumber: a.stepNumber,
        stepLabel: a.stepLabel ?? null,
        assignedApproverUserId: a.assignedApproverUserId ?? null,
        assignedApproverName: a.assignedApproverUserId
          ? userMap.get(a.assignedApproverUserId) ?? null
          : null,
        action: a.action,
        remarks: a.remarks ?? null,
        actedByName: a.actedByUserId ? userMap.get(a.actedByUserId) ?? null : null,
        actedAt: a.actedAt.toISOString(),
      })),
      permissions: permRows.map((p) => ({
        id: p.id,
        documentId: p.documentId,
        granteeType: p.granteeType,
        granteeId: p.granteeId ?? null,
        granteeCode: p.granteeCode ?? null,
        granteeLabel:
          p.granteeCode ??
          (p.granteeId ? deptMap.get(p.granteeId) ?? userMap.get(p.granteeId) ?? p.granteeId : p.granteeType),
        canView: p.canView,
        canDownload: p.canDownload,
        canEditMetadata: p.canEditMetadata,
        canUploadVersion: p.canUploadVersion,
        canApprove: p.canApprove,
        canArchive: p.canArchive,
        canShare: p.canShare,
        expiresAt: p.expiresAt ? p.expiresAt.toISOString() : null,
        isRevoked: p.isRevoked,
        createdAt: p.createdAt.toISOString(),
      })),
      shares: shareRows.map((s) => ({
        id: s.id,
        documentId: s.documentId,
        shareType: s.shareType === 'external_link' ? 'external_link' : 'internal',
        recipientUserId: s.recipientUserId ?? null,
        recipientUserName: s.recipientUserId ? userMap.get(s.recipientUserId) ?? null : null,
        recipientDepartmentId: s.recipientDepartmentId ?? null,
        recipientDepartmentName: s.recipientDepartmentId
          ? deptMap.get(s.recipientDepartmentId) ?? null
          : null,
        recipientRoleCode: s.recipientRoleCode ?? null,
        canDownload: s.canDownload,
        canPrint: s.canPrint,
        canEditMetadata: s.canEditMetadata,
        isActive: s.isActive,
        expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
        revokedAt: s.revokedAt ? s.revokedAt.toISOString() : null,
        accessCount: s.accessCount,
        lastAccessedAt: s.lastAccessedAt ? s.lastAccessedAt.toISOString() : null,
        sharedByName: s.sharedByUserId ? userMap.get(s.sharedByUserId) ?? null : null,
        remarks: s.remarks ?? null,
        createdAt: s.createdAt.toISOString(),
      })),
      activity: actRows.map((a) => ({
        id: a.id,
        documentId: a.documentId,
        versionId: a.versionId ?? null,
        action: a.action,
        actorUserId: a.actorUserId ?? null,
        actorName: a.actorName ?? null,
        ipAddress: a.ipAddress ?? null,
        remarks: a.remarks ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
      capabilities: {
        canDownload: caps.canDownload,
        canPrint: caps.canPrint,
        canEditMetadata: caps.canEditMetadata,
        canUploadVersion: caps.canUploadVersion,
        canApprove: caps.canApprove,
        canArchive: caps.canArchive,
        canShare: caps.canShare,
        canDelete: caps.canDelete,
      },
    };
  },

  async createDocument(input: CreateDmsDocumentInput, actorUserId: string) {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const settings = await getDmsSettingsRecord();

    const [cat] = await db
      .select()
      .from(dmsCategories)
      .where(eq(dmsCategories.id, input.categoryId))
      .limit(1);
    if (!cat) throw new NotFoundError('Selected DMS category not found');

    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, input.mediaAssetId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) throw new NotFoundError('Uploaded media file not found');

    if (!input.ignoreDuplicateWarning) {
      if (input.sha256Hash) {
        const [dupHash] = await db
          .select({ id: dmsDocuments.id, documentNumber: dmsDocuments.documentNumber })
          .from(dmsDocuments)
          .where(and(eq(dmsDocuments.sha256Hash, input.sha256Hash), isNull(dmsDocuments.deletedAt)))
          .limit(1);
        if (dupHash) {
          throw new ConflictError(
            `Duplicate file detected (matches ${dupHash.documentNumber}). Enable override to upload anyway.`,
          );
        }
      } else {
        const [dupName] = await db
          .select({ id: dmsDocuments.id, documentNumber: dmsDocuments.documentNumber })
          .from(dmsDocuments)
          .where(
            and(
              eq(dmsDocuments.fileName, asset.originalFilename),
              eq(dmsDocuments.categoryId, input.categoryId),
              isNull(dmsDocuments.deletedAt),
            ),
          )
          .limit(1);
        if (dupName) {
          throw new ConflictError(
            `A document with filename '${asset.originalFilename}' already exists (${dupName.documentNumber}).`,
          );
        }
      }
    }

    const today = new Date().toISOString().slice(0, 10);
    const retentionDays = cat.retentionDays || settings.defaultRetentionDays;
    const retentionUntil = addDaysIso(input.documentDate || today, retentionDays);
    const initialStatus = input.submitForApproval || cat.approvalRequired ? 'pending_approval' : 'approved';
    const fileExtension = getExtFromName(asset.originalFilename);

    const created = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(72849102)`);
      const year = new Date().getUTCFullYear();
      const prefix = `${settings.documentNumberPrefix || 'DOC'}-${year}-`;
      const existingNums = await tx
        .select({ num: dmsDocuments.documentNumber })
        .from(dmsDocuments);
      let maxSeq = 0;
      for (const row of existingNums) {
        if (row.num.startsWith(prefix)) {
          const parsed = Number.parseInt(row.num.slice(prefix.length), 10);
          if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
        }
      }
      const documentNumber = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;

      const [doc] = await tx
        .insert(dmsDocuments)
        .values({
          documentNumber,
          title: input.title,
          description: input.description || null,
          categoryId: input.categoryId,
          subcategoryId: input.subcategoryId || null,
          folderId: input.folderId || null,
          documentType: input.documentType,
          relatedModule: input.relatedModule,
          relatedRecordId: input.relatedRecordId || null,
          customerId: input.customerId || null,
          employeeId: input.employeeId || null,
          siteId: input.siteId || null,
          elevatorId: input.elevatorId || null,
          amcContractId: input.amcContractId || null,
          commercialDocumentId: input.commercialDocumentId || null,
          departmentId: input.departmentId || null,
          currentVersionNumber: 1,
          currentMediaAssetId: asset.id,
          fileName: asset.originalFilename,
          mimeType: asset.mimeType,
          fileExtension,
          fileSizeBytes: asset.bytes,
          sha256Hash: input.sha256Hash || null,
          documentDate: input.documentDate || today,
          expiryDate: input.expiryDate || null,
          isExpired: Boolean(input.expiryDate && input.expiryDate < today),
          tags: input.tags ?? [],
          remarks: input.remarks || null,
          status: initialStatus,
          isConfidential: Boolean(input.isConfidential),
          retentionUntil,
          approvedAt: initialStatus === 'approved' ? new Date() : null,
          approvedByUserId: initialStatus === 'approved' ? actorUserId : null,
          uploadedByUserId: actorUserId,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      const [ver] = await tx
        .insert(dmsDocumentVersions)
        .values({
          documentId: doc!.id,
          versionNumber: 1,
          versionLabel: 'v1.0',
          mediaAssetId: asset.id,
          fileName: asset.originalFilename,
          mimeType: asset.mimeType,
          fileExtension,
          fileSizeBytes: asset.bytes,
          sha256Hash: input.sha256Hash || null,
          changeDescription: 'Initial document upload',
          versionStatus: 'active',
          isCurrent: true,
          uploadedByUserId: actorUserId,
        })
        .returning();

      await tx
        .update(dmsDocuments)
        .set({ currentVersionId: ver!.id })
        .where(eq(dmsDocuments.id, doc!.id));

      if (initialStatus === 'pending_approval') {
        await tx.insert(dmsDocumentApprovals).values({
          documentId: doc!.id,
          versionId: ver!.id,
          stepNumber: 1,
          stepLabel: 'Initial Review & Approval',
          assignedApproverUserId: input.assignedApproverUserId || null,
          action: 'submitted',
          remarks: input.remarks || 'Submitted upon upload',
          actedByUserId: actorUserId,
        });
      }

      return { doc: { ...doc!, currentVersionId: ver!.id }, ver: ver! };
    });

    return created;
  },

  async updateMetadata(docId: string, input: UpdateDmsDocumentInput, actorUserId: string) {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);
    const updateData: Record<string, unknown> = {
      updatedBy: actorUserId,
      updatedAt: new Date(),
    };
    if (input.title !== undefined) updateData.title = input.title;
    if (input.description !== undefined) updateData.description = input.description || null;
    if (input.categoryId !== undefined) updateData.categoryId = input.categoryId;
    if (input.subcategoryId !== undefined) updateData.subcategoryId = input.subcategoryId || null;
    if (input.folderId !== undefined) updateData.folderId = input.folderId || null;
    if (input.documentType !== undefined) updateData.documentType = input.documentType;
    if (input.relatedModule !== undefined) updateData.relatedModule = input.relatedModule;
    if (input.relatedRecordId !== undefined) updateData.relatedRecordId = input.relatedRecordId || null;
    if (input.customerId !== undefined) updateData.customerId = input.customerId || null;
    if (input.employeeId !== undefined) updateData.employeeId = input.employeeId || null;
    if (input.siteId !== undefined) updateData.siteId = input.siteId || null;
    if (input.elevatorId !== undefined) updateData.elevatorId = input.elevatorId || null;
    if (input.amcContractId !== undefined) updateData.amcContractId = input.amcContractId || null;
    if (input.commercialDocumentId !== undefined) {
      updateData.commercialDocumentId = input.commercialDocumentId || null;
    }
    if (input.departmentId !== undefined) updateData.departmentId = input.departmentId || null;
    if (input.documentDate !== undefined) updateData.documentDate = input.documentDate || null;
    if (input.expiryDate !== undefined) {
      updateData.expiryDate = input.expiryDate || null;
      updateData.isExpired = Boolean(input.expiryDate && input.expiryDate < today);
    }
    if (input.tags !== undefined) updateData.tags = input.tags;
    if (input.remarks !== undefined) updateData.remarks = input.remarks || null;
    if (input.isConfidential !== undefined) updateData.isConfidential = input.isConfidential;

    const [updated] = await db
      .update(dmsDocuments)
      .set(updateData)
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .returning();
    if (!updated) throw new NotFoundError('Document not found');
    return updated;
  },

  async toggleFavorite(docId: string, userId: string): Promise<{ isFavorite: boolean }> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(dmsDocumentFavorites)
      .where(and(eq(dmsDocumentFavorites.documentId, docId), eq(dmsDocumentFavorites.userId, userId)))
      .limit(1);
    if (existing) {
      await db.delete(dmsDocumentFavorites).where(eq(dmsDocumentFavorites.id, existing.id));
      return { isFavorite: false };
    }
    await db.insert(dmsDocumentFavorites).values({ documentId: docId, userId });
    return { isFavorite: true };
  },

  async moveDocument(docId: string, folderId: string | null, actorUserId: string) {
    const db = getDb();
    if (folderId) {
      const [folder] = await db.select().from(dmsFolders).where(eq(dmsFolders.id, folderId)).limit(1);
      if (!folder || folder.isArchived) throw new NotFoundError('Target folder not found');
    }
    const [updated] = await db
      .update(dmsDocuments)
      .set({ folderId, updatedBy: actorUserId, updatedAt: new Date() })
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .returning();
    if (!updated) throw new NotFoundError('Document not found');
    return updated;
  },
};
