import { and, desc, eq } from 'drizzle-orm';
import type {
  CreateDmsCategoryInput,
  CreateDmsDocumentInput,
  CreateDmsFolderInput,
  CreateDmsShareInput,
  DmsApprovalActionInput,
  DmsArchiveInput,
  DmsBulkZipInput,
  DmsLegalHoldInput,
  DmsMoveDocumentInput,
  DmsRejectActionInput,
  DmsReportQuery,
  DmsSettingsInput,
  ListDmsDocumentsQuery,
  PaginationMeta,
  UpdateDmsCategoryInput,
  UpdateDmsDocumentInput,
  UpdateDmsFolderInput,
  UploadDmsVersionInput,
  UpsertDmsPermissionInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  dmsActivityLogs,
  dmsDocumentVersions,
} from '../../db/schema/index.js';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { mediaService } from '../media/media.service.js';
import { notificationsRepository } from '../notifications/notifications.repository.js';
import { dmsAnalyticsRepository } from './dms-analytics.repository.js';
import { dmsOpsRepository } from './dms-ops.repository.js';
import { ensureDmsDefaultsSeeded, getDmsSettingsRecord, upsertDmsSettingsRecord } from './dms-seed.helper.js';
import { dmsRepository } from './dms.repository.js';
import {
  assertCanAccessDmsDocument,
  loadDmsGrantOverlayForDocuments,
  recordDmsActivity,
  resolveDmsAccessScope,
  type DmsActionType,
} from './dms.scope.js';
import { buildZipBuffer } from './zip-builder.js';

export interface DmsActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

async function authorizeDoc(
  docId: string,
  auth: AuthContext,
  action: DmsActionType,
) {
  const scope = await resolveDmsAccessScope(auth);
  const raw = await dmsRepository.findRawById(docId);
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
    action,
    overlayMap.get(raw.id),
  );
  return { scope, raw, caps };
}

export const dmsService = {
  async getDashboard(auth: AuthContext) {
    const scope = await resolveDmsAccessScope(auth);
    return dmsAnalyticsRepository.getDmsDashboard(scope);
  },

  async listDocuments(query: ListDmsDocumentsQuery, auth: AuthContext) {
    const scope = await resolveDmsAccessScope(auth);
    const { items, totalItems } = await dmsRepository.listDocuments(query, scope);
    const pagination: PaginationMeta = {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    };
    return { items, pagination };
  },

  async getDocumentById(docId: string, auth: AuthContext) {
    const scope = await resolveDmsAccessScope(auth);
    const bundle = await dmsRepository.getDocumentBundle(docId, scope);
    await recordDmsActivity({
      documentId: docId,
      versionId: bundle.document.currentVersionId,
      action: 'viewed',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
    });
    return bundle;
  },

  async createDocument(input: CreateDmsDocumentInput, auth: AuthContext, meta: DmsActorMeta) {
    const { doc, ver } = await dmsRepository.createDocument(input, auth.user.id);
    const settings = await getDmsSettingsRecord();

    await recordDmsActivity({
      documentId: doc.id,
      versionId: ver.id,
      action: 'uploaded',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Uploaded ${doc.documentNumber} (${doc.title})`,
      metadata: {
        documentNumber: doc.documentNumber,
        fileName: doc.fileName,
        versionLabel: ver.versionLabel,
        status: doc.status,
      },
    });

    if (doc.status === 'pending_approval' && settings.notifyOnApproval && input.assignedApproverUserId) {
      await notificationsRepository.emitForUsers({
        userIds: [input.assignedApproverUserId],
        category: 'documents',
        module: 'documents',
        eventType: 'document.approval_pending',
        priority: 'high',
        severity: 'info',
        title: `Approval Pending: ${doc.documentNumber}`,
        message: `${auth.user.fullName} submitted "${doc.title}" for approval.`,
        actionPath: '/documents/approvals',
        relatedEntityType: 'dms_document',
        relatedEntityId: doc.id,
        requiredPermission: 'dms.read',
        createdByUserId: auth.user.id,
      });
    }

    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(doc.id, scope);
  },

  async updateMetadata(
    docId: string,
    input: UpdateDmsDocumentInput,
    auth: AuthContext,
    meta: DmsActorMeta,
  ) {
    await authorizeDoc(docId, auth, 'edit');
    await dmsRepository.updateMetadata(docId, input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: 'metadata_updated',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: 'Document metadata updated',
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async uploadNewVersion(
    docId: string,
    input: UploadDmsVersionInput,
    auth: AuthContext,
    meta: DmsActorMeta,
  ) {
    await authorizeDoc(docId, auth, 'upload_version');
    const { doc, ver } = await dmsOpsRepository.uploadNewVersion(docId, input, auth.user.id);
    await recordDmsActivity({
      documentId: doc.id,
      versionId: ver.id,
      action: 'version_uploaded',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Uploaded ${ver.versionLabel}: ${input.changeDescription}`,
      metadata: { versionLabel: ver.versionLabel, fileName: ver.fileName },
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(doc.id, scope);
  },

  async restoreVersion(
    docId: string,
    versionId: string,
    auth: AuthContext,
    meta: DmsActorMeta,
  ) {
    await authorizeDoc(docId, auth, 'upload_version');
    const { doc, ver, fromVersionLabel } = await dmsOpsRepository.restoreVersion(
      docId,
      versionId,
      auth.user.id,
    );
    await recordDmsActivity({
      documentId: doc.id,
      versionId: ver.id,
      action: 'version_restored',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Restored ${fromVersionLabel} as ${ver.versionLabel}`,
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(doc.id, scope);
  },

  async getSignedDownloadUrl(
    docId: string,
    auth: AuthContext,
    meta: DmsActorMeta,
    versionId?: string,
  ) {
    const { raw, caps } = await authorizeDoc(docId, auth, 'download');
    let targetMediaAssetId = raw.currentMediaAssetId;
    let targetVersionId = raw.currentVersionId ?? null;
    let fileName = raw.fileName;
    let mimeType = raw.mimeType;

    if (versionId) {
      const db = getDb();
      const [ver] = await db
        .select()
        .from(dmsDocumentVersions)
        .where(and(eq(dmsDocumentVersions.id, versionId), eq(dmsDocumentVersions.documentId, docId)))
        .limit(1);
      if (!ver) throw new NotFoundError('Requested document version not found');
      targetMediaAssetId = ver.mediaAssetId;
      targetVersionId = ver.id;
      fileName = ver.fileName;
      mimeType = ver.mimeType;
    }

    const signed = await mediaService.issueAuthorizedDownloadUrl(targetMediaAssetId, meta);
    await recordDmsActivity({
      documentId: docId,
      versionId: targetVersionId,
      action: versionId ? 'version_downloaded' : 'downloaded',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Downloaded ${fileName}`,
    });

    return {
      ...signed,
      fileName,
      mimeType,
      canPrint: caps.canPrint,
    };
  },

  async bulkDownloadZip(input: DmsBulkZipInput, auth: AuthContext, meta: DmsActorMeta) {
    const scope = await resolveDmsAccessScope(auth);
    const overlayMap = await loadDmsGrantOverlayForDocuments(scope, input.documentIds);
    const files: Array<{ name: string; data: Buffer }> = [];
    let totalBytes = 0;
    const maxTotalZipBytes = 100 * 1024 * 1024;

    for (const docId of input.documentIds) {
      const raw = await dmsRepository.findRawById(docId);
      if (!raw) throw new NotFoundError(`Document ${docId} not found`);
      assertCanAccessDmsDocument(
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
        'download',
        overlayMap.get(raw.id),
      );

      const signed = await mediaService.issueAuthorizedDownloadUrl(raw.currentMediaAssetId, meta);
      const response = await fetch(signed.signedUrl, { signal: AbortSignal.timeout(15_000) });
      if (!response.ok) {
        throw new ConflictError(`Failed to retrieve stored file for ${raw.documentNumber}`);
      }
      const arrBuf = await response.arrayBuffer();
      totalBytes += arrBuf.byteLength;
      if (totalBytes > maxTotalZipBytes) {
        throw new ConflictError('Combined ZIP download exceeds the 100 MB memory limit.');
      }
      files.push({
        name: `${raw.documentNumber}_${raw.fileName}`,
        data: Buffer.from(arrBuf),
      });

      await recordDmsActivity({
        documentId: raw.id,
        versionId: raw.currentVersionId,
        action: 'bulk_zip_downloaded',
        actorUserId: auth.user.id,
        actorName: auth.user.fullName,
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });
    }

    return buildZipBuffer(files);
  },

  async submitForApproval(docId: string, input: DmsApprovalActionInput, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'edit');
    const { doc, actionType } = await dmsOpsRepository.handleApproval(docId, 'submit', input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      versionId: doc.currentVersionId,
      action: actionType,
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: input.remarks || 'Submitted for approval',
    });

    const settings = await getDmsSettingsRecord();
    if (settings.notifyOnApproval && input.assignedApproverUserId) {
      await notificationsRepository.emitForUsers({
        userIds: [input.assignedApproverUserId],
        category: 'documents',
        module: 'documents',
        eventType: 'document.approval_pending',
        priority: 'high',
        severity: 'info',
        title: `Approval Pending: ${doc.documentNumber}`,
        message: `${auth.user.fullName} submitted "${doc.title}" for approval.`,
        actionPath: '/documents/approvals',
        relatedEntityType: 'dms_document',
        relatedEntityId: doc.id,
        requiredPermission: 'dms.read',
        createdByUserId: auth.user.id,
      });
    }
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async approveDocument(docId: string, input: DmsApprovalActionInput, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'approve');
    const { doc } = await dmsOpsRepository.handleApproval(docId, 'approve', input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      versionId: doc.currentVersionId,
      action: 'approved',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: input.remarks || 'Approved',
    });

    if (doc.uploadedByUserId && doc.uploadedByUserId !== auth.user.id) {
      await notificationsRepository.emitForUsers({
        userIds: [doc.uploadedByUserId],
        category: 'documents',
        module: 'documents',
        eventType: 'document.approved',
        priority: 'normal',
        severity: 'info',
        title: `Document Approved: ${doc.documentNumber}`,
        message: `"${doc.title}" was approved by ${auth.user.fullName}.`,
        actionPath: '/documents/library',
        relatedEntityType: 'dms_document',
        relatedEntityId: doc.id,
        requiredPermission: 'dms.read',
        createdByUserId: auth.user.id,
      });
    }

    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async rejectDocument(
    docId: string,
    mode: 'reject' | 'changes_requested',
    input: DmsRejectActionInput,
    auth: AuthContext,
    meta: DmsActorMeta,
  ) {
    await authorizeDoc(docId, auth, 'approve');
    const { doc, actionType } = await dmsOpsRepository.handleApproval(docId, mode, input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      versionId: doc.currentVersionId,
      action: actionType,
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: input.remarks,
    });

    if (doc.uploadedByUserId && doc.uploadedByUserId !== auth.user.id) {
      await notificationsRepository.emitForUsers({
        userIds: [doc.uploadedByUserId],
        category: 'documents',
        module: 'documents',
        eventType: mode === 'reject' ? 'document.rejected' : 'document.changes_requested',
        priority: mode === 'reject' ? 'high' : 'normal',
        severity: mode === 'reject' ? 'warning' : 'info',
        title:
          mode === 'reject'
            ? `Document Rejected: ${doc.documentNumber}`
            : `Changes Requested: ${doc.documentNumber}`,
        message: `"${doc.title}": ${input.remarks}`,
        actionPath: '/documents/library',
        relatedEntityType: 'dms_document',
        relatedEntityId: doc.id,
        requiredPermission: 'dms.read',
        createdByUserId: auth.user.id,
      });
    }

    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async archiveDocument(
    docId: string,
    archive: boolean,
    input: DmsArchiveInput,
    auth: AuthContext,
    meta: DmsActorMeta,
  ) {
    await authorizeDoc(docId, auth, 'archive');
    await dmsOpsRepository.setArchiveState(docId, archive, input.reason ?? null, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: archive ? 'archived' : 'restored',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: input.reason || (archive ? 'Archived' : 'Restored from archive'),
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async setLegalHold(docId: string, input: DmsLegalHoldInput, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'archive');
    await dmsOpsRepository.setLegalHold(docId, input.legalHold, input.reason, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: input.legalHold ? 'legal_hold_enabled' : 'legal_hold_released',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: input.reason,
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async deleteDocument(docId: string, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'delete');
    const deleted = await dmsOpsRepository.deleteDocumentSafely(docId, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: 'deleted',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Deleted ${deleted.documentNumber}`,
    });
    return { deleted: true, id: docId };
  },

  async toggleFavorite(docId: string, auth: AuthContext) {
    await authorizeDoc(docId, auth, 'view');
    return dmsRepository.toggleFavorite(docId, auth.user.id);
  },

  async moveDocument(docId: string, input: DmsMoveDocumentInput, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'edit');
    await dmsRepository.moveDocument(docId, input.folderId || null, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: 'moved_folder',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Moved to folder ${input.folderId ?? 'Root'}`,
    });
    const scope = await resolveDmsAccessScope(auth);
    return dmsRepository.getDocumentBundle(docId, scope);
  },

  async upsertPermission(docId: string, input: UpsertDmsPermissionInput, auth: AuthContext, meta: DmsActorMeta) {
    await authorizeDoc(docId, auth, 'share');
    const perm = await dmsOpsRepository.upsertPermission(docId, input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: 'permission_granted',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Granted ${input.granteeType} permissions`,
    });
    return perm;
  },

  async revokePermission(permId: string, auth: AuthContext, meta: DmsActorMeta) {
    const existing = await dmsOpsRepository.findPermissionById(permId);
    if (!existing) throw new NotFoundError('Permission grant not found');
    await authorizeDoc(existing.documentId, auth, 'share');
    const perm = await dmsOpsRepository.revokePermission(permId, auth.user.id);
    await recordDmsActivity({
      documentId: perm.documentId,
      action: 'permission_revoked',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return perm;
  },

  async createShare(docId: string, input: CreateDmsShareInput, auth: AuthContext, meta: DmsActorMeta) {
    const { raw } = await authorizeDoc(docId, auth, 'share');
    const { share, externalToken } = await dmsOpsRepository.createShare(docId, input, auth.user.id);
    await recordDmsActivity({
      documentId: docId,
      action: 'shared',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
      remarks: `Shared (${input.shareType})`,
    });

    if (input.shareType === 'internal' && input.recipientUserId) {
      const settings = await getDmsSettingsRecord();
      if (settings.notifyOnShare) {
        await notificationsRepository.emitForUsers({
          userIds: [input.recipientUserId],
          category: 'documents',
          module: 'documents',
          eventType: 'document.shared',
          priority: 'normal',
          severity: 'info',
          title: `Document Shared: ${raw.documentNumber}`,
          message: `${auth.user.fullName} shared "${raw.title}" with you.`,
          actionPath: '/documents/shared',
          relatedEntityType: 'dms_document',
          relatedEntityId: raw.id,
          requiredPermission: 'dms.read',
          createdByUserId: auth.user.id,
        });
      }
    }

    return { share, externalToken };
  },

  async revokeShare(shareId: string, auth: AuthContext, meta: DmsActorMeta) {
    const existing = await dmsOpsRepository.findShareById(shareId);
    if (!existing) throw new NotFoundError('Share record not found');
    await authorizeDoc(existing.documentId, auth, 'share');
    const share = await dmsOpsRepository.revokeShare(shareId, auth.user.id);
    await recordDmsActivity({
      documentId: share.documentId,
      action: 'access_revoked',
      actorUserId: auth.user.id,
      actorName: auth.user.fullName,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return share;
  },

  async downloadViaExternalToken(rawToken: string, meta: DmsActorMeta) {
    const share = await dmsOpsRepository.resolveExternalShareToken(rawToken);
    const raw = await dmsRepository.findRawById(share.documentId);
    if (!raw || !share.canDownload) throw new NotFoundError('Shared document unavailable');
    const signed = await mediaService.issueAuthorizedDownloadUrl(raw.currentMediaAssetId, meta);
    await recordDmsActivity({
      documentId: raw.id,
      action: 'external_share_downloaded',
      actorUserId: meta.actorUserId || null,
      actorName: 'External Share Token',
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return { ...signed, fileName: raw.fileName };
  },

  listCategories: () => dmsOpsRepository.listCategories(),
  createCategory: (input: CreateDmsCategoryInput, actorUserId: string) =>
    dmsOpsRepository.createCategory(input, actorUserId),
  updateCategory: (categoryId: string, input: UpdateDmsCategoryInput, actorUserId: string) =>
    dmsOpsRepository.updateCategory(categoryId, input, actorUserId),

  listFolders: () => dmsOpsRepository.listFolders(),
  createFolder: (input: CreateDmsFolderInput, actorUserId: string) =>
    dmsOpsRepository.createFolder(input, actorUserId),
  updateFolder: (folderId: string, input: UpdateDmsFolderInput, actorUserId: string) =>
    dmsOpsRepository.updateFolder(folderId, input, actorUserId),
  archiveFolder: (folderId: string, actorUserId: string) =>
    dmsOpsRepository.archiveFolder(folderId, actorUserId),

  async getSettings(): Promise<DmsSettingsInput> {
    await ensureDmsDefaultsSeeded();
    return getDmsSettingsRecord();
  },

  async updateSettings(input: DmsSettingsInput, actorUserId: string) {
    return upsertDmsSettingsRecord(input, actorUserId);
  },

  syncExpiryReminders: () => dmsOpsRepository.syncDmsExpiryReminders(),

  async getActivityFeed(auth: AuthContext) {
    const scope = await resolveDmsAccessScope(auth);
    const db = getDb();
    const rows = await db
      .select()
      .from(dmsActivityLogs)
      .orderBy(desc(dmsActivityLogs.createdAt))
      .limit(200);
    if (scope.isFullDmsAdmin) {
      return rows.map((a) => ({
        id: a.id,
        documentId: a.documentId,
        versionId: a.versionId ?? null,
        action: a.action,
        actorUserId: a.actorUserId ?? null,
        actorName: a.actorName ?? null,
        ipAddress: a.ipAddress ?? null,
        remarks: a.remarks ?? null,
        createdAt: a.createdAt.toISOString(),
      }));
    }
    const visible = await dmsRepository.listDocuments(
      { page: 1, pageSize: 500, sortOrder: 'desc', quickView: 'all', relatedModule: 'all', archived: 'all', expiryStatus: 'all', status: 'all' },
      scope,
    );
    const allowedSet = new Set(visible.items.map((d) => d.id));
    return rows
      .filter((r) => allowedSet.has(r.documentId))
      .map((a) => ({
        id: a.id,
        documentId: a.documentId,
        versionId: a.versionId ?? null,
        action: a.action,
        actorUserId: a.actorUserId ?? null,
        actorName: a.actorName ?? null,
        ipAddress: a.ipAddress ?? null,
        remarks: a.remarks ?? null,
        createdAt: a.createdAt.toISOString(),
      }));
  },

  listOrphans: () => dmsAnalyticsRepository.listOrphanMediaAssets(),
  cleanupOrphans: () => dmsAnalyticsRepository.cleanupOrphanMediaAssets(),

  async generateReport(query: DmsReportQuery, auth: AuthContext) {
    const scope = await resolveDmsAccessScope(auth);
    return dmsAnalyticsRepository.generateDmsReport(query, scope);
  },

  async generateReportPdf(query: DmsReportQuery, auth: AuthContext) {
    const report = await this.generateReport(query, auth);
    return dmsAnalyticsRepository.renderReportPdf(report);
  },
};
