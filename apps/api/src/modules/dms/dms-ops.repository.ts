import crypto from 'node:crypto';
import path from 'node:path';
import {
  and,
  asc,
  eq,
  isNull,
  ne,
  sql,
} from 'drizzle-orm';
import type {
  CreateDmsCategoryInput,
  CreateDmsFolderInput,
  CreateDmsShareInput,
  DmsApprovalActionInput,
  DmsCategoryItem,
  DmsFolderItem,
  DmsRejectActionInput,
  UpdateDmsCategoryInput,
  UpdateDmsFolderInput,
  UploadDmsVersionInput,
  UpsertDmsPermissionInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customerDocuments,
  departments,
  dmsCategories,
  dmsDocumentApprovals,
  dmsDocumentExpiryLogs,
  dmsDocumentPermissions,
  dmsDocuments,
  dmsDocumentShares,
  dmsDocumentVersions,
  dmsFolders,
  employeeDocuments,
  mediaAssets,
  taskAttachments,
  userRoles,
  roles,
} from '../../db/schema/index.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { notificationsRepository } from '../notifications/notifications.repository.js';
import { ensureDmsDefaultsSeeded, getDmsSettingsRecord } from './dms-seed.helper.js';

function slugifyFolder(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120) || 'folder';
}

export const dmsOpsRepository = {
  async listCategories(): Promise<DmsCategoryItem[]> {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const [cats, counts] = await Promise.all([
      db.select().from(dmsCategories).orderBy(asc(dmsCategories.sortOrder), asc(dmsCategories.name)),
      db
        .select({
          categoryId: dmsDocuments.categoryId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(dmsDocuments)
        .where(isNull(dmsDocuments.deletedAt))
        .groupBy(dmsDocuments.categoryId),
    ]);
    const countMap = new Map(counts.map((c) => [c.categoryId, Number(c.count)]));
    const byId = new Map(cats.map((c) => [c.id, c.name]));

    return cats.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description ?? null,
      icon: c.icon,
      parentId: c.parentId ?? null,
      parentName: c.parentId ? byId.get(c.parentId) ?? null : null,
      approvalRequired: c.approvalRequired,
      approvalLevels: c.approvalLevels,
      expiryTrackingEnabled: c.expiryTrackingEnabled,
      reminderDays: Array.isArray(c.reminderDays) ? c.reminderDays : [30, 15, 7, 1, 0],
      retentionDays: c.retentionDays,
      defaultPermissionRoles: Array.isArray(c.defaultPermissionRoles) ? c.defaultPermissionRoles : [],
      isActive: c.isActive,
      sortOrder: c.sortOrder,
      documentCount: countMap.get(c.id) ?? 0,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  },

  async createCategory(input: CreateDmsCategoryInput, actorUserId: string) {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const [inserted] = await db
      .insert(dmsCategories)
      .values({
        code: input.code,
        name: input.name,
        description: input.description || null,
        icon: input.icon,
        parentId: input.parentId || null,
        approvalRequired: input.approvalRequired,
        approvalLevels: input.approvalLevels,
        expiryTrackingEnabled: input.expiryTrackingEnabled,
        reminderDays: input.reminderDays,
        retentionDays: input.retentionDays,
        defaultPermissionRoles: input.defaultPermissionRoles,
        isActive: input.isActive,
        sortOrder: input.sortOrder,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return inserted!;
  },

  async updateCategory(categoryId: string, input: UpdateDmsCategoryInput, actorUserId: string) {
    const db = getDb();
    const data: Record<string, unknown> = { updatedBy: actorUserId, updatedAt: new Date() };
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description || null;
    if (input.icon !== undefined) data.icon = input.icon;
    if (input.parentId !== undefined) data.parentId = input.parentId || null;
    if (input.approvalRequired !== undefined) data.approvalRequired = input.approvalRequired;
    if (input.approvalLevels !== undefined) data.approvalLevels = input.approvalLevels;
    if (input.expiryTrackingEnabled !== undefined) data.expiryTrackingEnabled = input.expiryTrackingEnabled;
    if (input.reminderDays !== undefined) data.reminderDays = input.reminderDays;
    if (input.retentionDays !== undefined) data.retentionDays = input.retentionDays;
    if (input.defaultPermissionRoles !== undefined) {
      data.defaultPermissionRoles = input.defaultPermissionRoles;
    }
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;

    const [updated] = await db
      .update(dmsCategories)
      .set(data)
      .where(eq(dmsCategories.id, categoryId))
      .returning();
    if (!updated) throw new NotFoundError('Category not found');
    return updated;
  },

  async listFolders(): Promise<DmsFolderItem[]> {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const [folders, depts, counts] = await Promise.all([
      db.select().from(dmsFolders).orderBy(asc(dmsFolders.name)),
      db.select({ id: departments.id, name: departments.name }).from(departments),
      db
        .select({ folderId: dmsDocuments.folderId, count: sql<number>`COUNT(*)::int` })
        .from(dmsDocuments)
        .where(isNull(dmsDocuments.deletedAt))
        .groupBy(dmsDocuments.folderId),
    ]);
    const deptMap = new Map(depts.map((d) => [d.id, d.name]));
    const countMap = new Map(counts.filter((c) => Boolean(c.folderId)).map((c) => [c.folderId!, Number(c.count)]));

    return folders.map((f) => ({
      id: f.id,
      name: f.name,
      slug: f.slug,
      parentId: f.parentId ?? null,
      categoryId: f.categoryId ?? null,
      moduleScope: f.moduleScope ?? null,
      departmentId: f.departmentId ?? null,
      departmentName: f.departmentId ? deptMap.get(f.departmentId) ?? null : null,
      permissionRoles: Array.isArray(f.permissionRoles) ? f.permissionRoles : [],
      isSystem: f.isSystem,
      isArchived: f.isArchived,
      documentCount: countMap.get(f.id) ?? 0,
      createdAt: f.createdAt.toISOString(),
    }));
  },

  async createFolder(input: CreateDmsFolderInput, actorUserId: string) {
    const db = getDb();
    const slug = `${slugifyFolder(input.name)}-${crypto.randomBytes(2).toString('hex')}`;
    const [folder] = await db
      .insert(dmsFolders)
      .values({
        name: input.name,
        slug,
        parentId: input.parentId || null,
        categoryId: input.categoryId || null,
        moduleScope: input.moduleScope ?? null,
        departmentId: input.departmentId || null,
        permissionRoles: input.permissionRoles ?? [],
        isSystem: false,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return folder!;
  },

  async updateFolder(folderId: string, input: UpdateDmsFolderInput, actorUserId: string) {
    if (input.parentId && input.parentId === folderId) {
      throw new ConflictError('A folder cannot be moved into itself');
    }
    const db = getDb();
    const data: Record<string, unknown> = { updatedBy: actorUserId, updatedAt: new Date() };
    if (input.name !== undefined) data.name = input.name;
    if (input.parentId !== undefined) data.parentId = input.parentId || null;
    if (input.categoryId !== undefined) data.categoryId = input.categoryId || null;
    if (input.departmentId !== undefined) data.departmentId = input.departmentId || null;
    if (input.permissionRoles !== undefined) data.permissionRoles = input.permissionRoles;

    const [updated] = await db.update(dmsFolders).set(data).where(eq(dmsFolders.id, folderId)).returning();
    if (!updated) throw new NotFoundError('Folder not found');
    return updated;
  },

  async archiveFolder(folderId: string, actorUserId: string) {
    const db = getDb();
    const [folder] = await db.select().from(dmsFolders).where(eq(dmsFolders.id, folderId)).limit(1);
    if (!folder) throw new NotFoundError('Folder not found');
    if (folder.isSystem) throw new ConflictError('Default root system folders cannot be archived');
    const [updated] = await db
      .update(dmsFolders)
      .set({ isArchived: true, archivedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(dmsFolders.id, folderId))
      .returning();
    return updated!;
  },

  async uploadNewVersion(docId: string, input: UploadDmsVersionInput, actorUserId: string) {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, input.mediaAssetId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) throw new NotFoundError('Uploaded version file not found');

    const fileExtension = path.extname(asset.originalFilename).replace(/^\./, '').toLowerCase() || 'bin';
    const today = new Date().toISOString().slice(0, 10);

    return db.transaction(async (tx) => {
      const [doc] = await tx
        .select()
        .from(dmsDocuments)
        .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
        .limit(1);
      if (!doc) throw new NotFoundError('Document not found');

      const nextVersionNum = doc.currentVersionNumber + 1;
      await tx
        .update(dmsDocumentVersions)
        .set({ isCurrent: false, versionStatus: 'superseded' })
        .where(eq(dmsDocumentVersions.documentId, docId));

      const [ver] = await tx
        .insert(dmsDocumentVersions)
        .values({
          documentId: docId,
          versionNumber: nextVersionNum,
          versionLabel: `v${nextVersionNum}.0`,
          mediaAssetId: asset.id,
          fileName: asset.originalFilename,
          mimeType: asset.mimeType,
          fileExtension,
          fileSizeBytes: asset.bytes,
          sha256Hash: input.sha256Hash || null,
          changeDescription: input.changeDescription,
          versionStatus: 'active',
          isCurrent: true,
          uploadedByUserId: actorUserId,
        })
        .returning();

      const nextStatus = input.resubmitApproval ? 'pending_approval' : doc.status === 'rejected' || doc.status === 'changes_requested' ? 'pending_approval' : doc.status;

      const [updatedDoc] = await tx
        .update(dmsDocuments)
        .set({
          currentVersionId: ver!.id,
          currentVersionNumber: nextVersionNum,
          currentMediaAssetId: asset.id,
          fileName: asset.originalFilename,
          mimeType: asset.mimeType,
          fileExtension,
          fileSizeBytes: asset.bytes,
          sha256Hash: input.sha256Hash || doc.sha256Hash,
          expiryDate: input.expiryDate !== undefined ? input.expiryDate || null : doc.expiryDate,
          isExpired: input.expiryDate ? input.expiryDate < today : doc.isExpired,
          status: nextStatus,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(dmsDocuments.id, docId))
        .returning();

      return { doc: updatedDoc!, ver: ver! };
    });
  },

  async restoreVersion(docId: string, versionId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [doc] = await tx
        .select()
        .from(dmsDocuments)
        .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
        .limit(1);
      if (!doc) throw new NotFoundError('Document not found');

      const [targetVer] = await tx
        .select()
        .from(dmsDocumentVersions)
        .where(and(eq(dmsDocumentVersions.id, versionId), eq(dmsDocumentVersions.documentId, docId)))
        .limit(1);
      if (!targetVer) throw new NotFoundError('Target version not found');

      const nextVersionNum = doc.currentVersionNumber + 1;
      await tx
        .update(dmsDocumentVersions)
        .set({ isCurrent: false, versionStatus: 'superseded' })
        .where(eq(dmsDocumentVersions.documentId, docId));

      const [restoredVer] = await tx
        .insert(dmsDocumentVersions)
        .values({
          documentId: docId,
          versionNumber: nextVersionNum,
          versionLabel: `v${nextVersionNum}.0`,
          mediaAssetId: targetVer.mediaAssetId,
          fileName: targetVer.fileName,
          mimeType: targetVer.mimeType,
          fileExtension: targetVer.fileExtension,
          fileSizeBytes: targetVer.fileSizeBytes,
          sha256Hash: targetVer.sha256Hash,
          changeDescription: `Restored from ${targetVer.versionLabel}`,
          versionStatus: 'restored',
          isCurrent: true,
          restoredFromVersionId: targetVer.id,
          uploadedByUserId: actorUserId,
        })
        .returning();

      const [updatedDoc] = await tx
        .update(dmsDocuments)
        .set({
          currentVersionId: restoredVer!.id,
          currentVersionNumber: nextVersionNum,
          currentMediaAssetId: targetVer.mediaAssetId,
          fileName: targetVer.fileName,
          mimeType: targetVer.mimeType,
          fileExtension: targetVer.fileExtension,
          fileSizeBytes: targetVer.fileSizeBytes,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(dmsDocuments.id, docId))
        .returning();

      return { doc: updatedDoc!, ver: restoredVer!, fromVersionLabel: targetVer.versionLabel };
    });
  },

  async handleApproval(
    docId: string,
    mode: 'submit' | 'approve' | 'reject' | 'changes_requested',
    input: DmsApprovalActionInput | DmsRejectActionInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [doc] = await tx
        .select()
        .from(dmsDocuments)
        .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
        .limit(1);
      if (!doc) throw new NotFoundError('Document not found');
      if (doc.status === 'archived') throw new ConflictError('Restore archived document before changing approval');

      const [cat] = await tx
        .select()
        .from(dmsCategories)
        .where(eq(dmsCategories.id, doc.categoryId))
        .limit(1);

      const history = await tx
        .select()
        .from(dmsDocumentApprovals)
        .where(eq(dmsDocumentApprovals.documentId, docId));

      let nextStatus = doc.status;
      let actionType: 'submitted' | 'approved' | 'rejected' | 'changes_requested' | 'resubmitted' = 'submitted';
      let stepNumber = 1;

      if (mode === 'submit') {
        actionType = doc.status === 'changes_requested' || doc.status === 'rejected' ? 'resubmitted' : 'submitted';
        nextStatus = 'pending_approval';
      } else if (mode === 'approve') {
        const requiredLevels = cat?.approvalLevels ?? 1;
        const approvedCount = history.filter((h) => h.versionId === doc.currentVersionId && h.action === 'approved').length + 1;
        stepNumber = approvedCount;
        actionType = 'approved';
        nextStatus = approvedCount >= requiredLevels ? 'approved' : 'pending_approval';
      } else if (mode === 'reject') {
        actionType = 'rejected';
        nextStatus = 'rejected';
      } else {
        actionType = 'changes_requested';
        nextStatus = 'changes_requested';
      }

      await tx.insert(dmsDocumentApprovals).values({
        documentId: docId,
        versionId: doc.currentVersionId ?? null,
        stepNumber,
        stepLabel:
          mode === 'submit'
            ? 'Submitted for Review'
            : mode === 'approve'
              ? `Level ${stepNumber} Approval`
              : mode === 'reject'
                ? 'Rejected'
                : 'Changes Requested',
        assignedApproverUserId:
          'assignedApproverUserId' in input ? input.assignedApproverUserId || null : null,
        action: actionType,
        remarks: input.remarks || null,
        actedByUserId: actorUserId,
      });

      const [updated] = await tx
        .update(dmsDocuments)
        .set({
          status: nextStatus,
          approvedAt: nextStatus === 'approved' ? new Date() : doc.approvedAt,
          approvedByUserId: nextStatus === 'approved' ? actorUserId : doc.approvedByUserId,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(dmsDocuments.id, docId))
        .returning();

      return { doc: updated!, actionType };
    });
  },

  async setArchiveState(docId: string, archive: boolean, reason: string | null, actorUserId: string) {
    const db = getDb();
    const [doc] = await db
      .select()
      .from(dmsDocuments)
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .limit(1);
    if (!doc) throw new NotFoundError('Document not found');

    const [updated] = await db
      .update(dmsDocuments)
      .set({
        status: archive ? 'archived' : 'approved',
        archivedAt: archive ? new Date() : null,
        archivedByUserId: archive ? actorUserId : null,
        archiveReason: archive ? reason || 'Archived by administrator' : null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(dmsDocuments.id, docId))
      .returning();
    return updated!;
  },

  async setLegalHold(docId: string, legalHold: boolean, reason: string, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(dmsDocuments)
      .set({
        legalHold,
        remarks: reason,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .returning();
    if (!updated) throw new NotFoundError('Document not found');
    return updated;
  },

  async deleteDocumentSafely(docId: string, actorUserId: string) {
    const db = getDb();
    const today = new Date().toISOString().slice(0, 10);
    const [doc] = await db
      .select()
      .from(dmsDocuments)
      .where(and(eq(dmsDocuments.id, docId), isNull(dmsDocuments.deletedAt)))
      .limit(1);
    if (!doc) throw new NotFoundError('Document not found');
    if (doc.legalHold) {
      throw new ConflictError('Document is under Legal Hold and cannot be deleted.');
    }
    if (doc.retentionUntil && doc.retentionUntil > today) {
      throw new ConflictError(
        `Document is protected by retention policy until ${doc.retentionUntil}. Archive instead of deleting.`,
      );
    }

    const [updated] = await db
      .update(dmsDocuments)
      .set({ deletedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(dmsDocuments.id, docId))
      .returning();

    // Check if any active version or cross-module table still references this mediaAssetId before soft-deleting media asset
    const [otherDmsRef, empRef, custRef, taskRef] = await Promise.all([
      db
        .select({ id: dmsDocumentVersions.id })
        .from(dmsDocumentVersions)
        .innerJoin(dmsDocuments, eq(dmsDocumentVersions.documentId, dmsDocuments.id))
        .where(
          and(
            eq(dmsDocumentVersions.mediaAssetId, doc.currentMediaAssetId),
            isNull(dmsDocuments.deletedAt),
            ne(dmsDocuments.id, docId),
          ),
        )
        .limit(1),
      db
        .select({ id: employeeDocuments.id })
        .from(employeeDocuments)
        .where(and(eq(employeeDocuments.mediaAssetId, doc.currentMediaAssetId), isNull(employeeDocuments.deletedAt)))
        .limit(1),
      db
        .select({ id: customerDocuments.id })
        .from(customerDocuments)
        .where(eq(customerDocuments.mediaAssetId, doc.currentMediaAssetId))
        .limit(1),
      db
        .select({ id: taskAttachments.id })
        .from(taskAttachments)
        .where(eq(taskAttachments.mediaAssetId, doc.currentMediaAssetId))
        .limit(1),
    ]);

    if (!otherDmsRef.length && !empRef.length && !custRef.length && !taskRef.length) {
      await db
        .update(mediaAssets)
        .set({ deletedAt: new Date() })
        .where(eq(mediaAssets.id, doc.currentMediaAssetId));
    }

    return updated!;
  },

  async upsertPermission(docId: string, input: UpsertDmsPermissionInput, actorUserId: string) {
    const db = getDb();
    const [perm] = await db
      .insert(dmsDocumentPermissions)
      .values({
        documentId: docId,
        granteeType: input.granteeType,
        granteeId: input.granteeId || null,
        granteeCode: input.granteeCode || null,
        canView: input.canView,
        canDownload: input.canDownload,
        canEditMetadata: input.canEditMetadata,
        canUploadVersion: input.canUploadVersion,
        canApprove: input.canApprove,
        canArchive: input.canArchive,
        canShare: input.canShare,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        grantedByUserId: actorUserId,
      })
      .returning();
    return perm!;
  },

  async findPermissionById(permId: string) {
    const db = getDb();
    const [perm] = await db
      .select()
      .from(dmsDocumentPermissions)
      .where(eq(dmsDocumentPermissions.id, permId))
      .limit(1);
    return perm ?? null;
  },

  async revokePermission(permId: string, actorUserId: string) {
    const db = getDb();
    const [perm] = await db
      .update(dmsDocumentPermissions)
      .set({ isRevoked: true, revokedAt: new Date(), revokedByUserId: actorUserId, updatedAt: new Date() })
      .where(eq(dmsDocumentPermissions.id, permId))
      .returning();
    if (!perm) throw new NotFoundError('Permission grant not found');
    return perm;
  },

  async createShare(docId: string, input: CreateDmsShareInput, actorUserId: string) {
    const settings = await getDmsSettingsRecord();
    if (input.shareType === 'external_link' && !settings.enableExternalSharing) {
      throw new ForbiddenError('External public link sharing is disabled by Document Management security settings.');
    }
    const db = getDb();
    const rawToken =
      input.shareType === 'external_link' ? crypto.randomBytes(24).toString('base64url') : null;
    const tokenHash = rawToken
      ? crypto.createHash('sha256').update(rawToken).digest('hex')
      : null;

    const defaultExtExpiry =
      input.shareType === 'external_link' && !input.expiresAt
        ? new Date(Date.now() + settings.externalLinkMaxHours * 3600 * 1000)
        : input.expiresAt
          ? new Date(input.expiresAt)
          : null;

    const [share] = await db
      .insert(dmsDocumentShares)
      .values({
        documentId: docId,
        shareType: input.shareType,
        recipientUserId: input.recipientUserId || null,
        recipientDepartmentId: input.recipientDepartmentId || null,
        recipientRoleCode: input.recipientRoleCode || null,
        tokenHash,
        canDownload: input.canDownload,
        canPrint: input.canPrint,
        canEditMetadata: input.canEditMetadata,
        expiresAt: defaultExtExpiry,
        sharedByUserId: actorUserId,
        remarks: input.remarks || null,
      })
      .returning();

    return { share: share!, externalToken: rawToken };
  },

  async findShareById(shareId: string) {
    const db = getDb();
    const [share] = await db
      .select()
      .from(dmsDocumentShares)
      .where(eq(dmsDocumentShares.id, shareId))
      .limit(1);
    return share ?? null;
  },

  async revokeShare(shareId: string, actorUserId: string) {
    const db = getDb();
    const [share] = await db
      .update(dmsDocumentShares)
      .set({ isActive: false, revokedAt: new Date(), revokedByUserId: actorUserId })
      .where(eq(dmsDocumentShares.id, shareId))
      .returning();
    if (!share) throw new NotFoundError('Share record not found');
    return share;
  },

  async resolveExternalShareToken(rawToken: string) {
    const settings = await getDmsSettingsRecord();
    if (!settings.enableExternalSharing) {
      throw new ForbiddenError('External link sharing is disabled');
    }
    const db = getDb();
    const hash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const [share] = await db
      .select()
      .from(dmsDocumentShares)
      .where(
        and(
          eq(dmsDocumentShares.tokenHash, hash),
          eq(dmsDocumentShares.isActive, true),
          isNull(dmsDocumentShares.revokedAt),
        ),
      )
      .limit(1);
    if (!share) throw new NotFoundError('Share link is invalid or revoked');
    if (share.expiresAt && share.expiresAt < new Date()) {
      throw new ForbiddenError('Share link has expired');
    }

    await db
      .update(dmsDocumentShares)
      .set({ accessCount: share.accessCount + 1, lastAccessedAt: new Date() })
      .where(eq(dmsDocumentShares.id, share.id));

    return share;
  },

  async syncDmsExpiryReminders(): Promise<{ updatedExpired: number; createdReminders: number }> {
    await ensureDmsDefaultsSeeded();
    const db = getDb();
    const settings = await getDmsSettingsRecord();
    const today = new Date().toISOString().slice(0, 10);
    const todayMs = Date.parse(`${today}T00:00:00Z`);

    const [docs, cats] = await Promise.all([
      db
        .select()
        .from(dmsDocuments)
        .where(and(isNull(dmsDocuments.deletedAt), ne(dmsDocuments.status, 'archived'))),
      db.select().from(dmsCategories),
    ]);
    const catMap = new Map(cats.map((c) => [c.id, c]));

    let updatedExpired = 0;
    let createdReminders = 0;

    // Fetch admin / HR recipients once for expiry alerts
    const adminRoles = await db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .innerJoin(roles, eq(userRoles.roleId, roles.id))
      .where(sql`${roles.code} IN ('ceo_super_admin', 'system_admin', 'hr_manager')`);
    const adminUserIds = Array.from(new Set(adminRoles.map((r) => r.userId)));

    for (const doc of docs) {
      if (!doc.expiryDate) continue;
      const isExp = doc.expiryDate < today;
      if (isExp !== doc.isExpired) {
        await db.update(dmsDocuments).set({ isExpired: isExp }).where(eq(dmsDocuments.id, doc.id));
        if (isExp) updatedExpired += 1;
      }

      const diffDays = Math.round((Date.parse(`${doc.expiryDate}T00:00:00Z`) - todayMs) / 86400000);
      const cat = catMap.get(doc.categoryId);
      const intervals =
        cat && Array.isArray(cat.reminderDays) && cat.reminderDays.length > 0
          ? cat.reminderDays
          : settings.expiryReminderIntervals;

      for (const interval of intervals) {
        if (diffDays <= interval && diffDays >= 0) {
          const [logged] = await db
            .insert(dmsDocumentExpiryLogs)
            .values({
              documentId: doc.id,
              reminderIntervalDays: interval,
              expiryDate: doc.expiryDate,
            })
            .onConflictDoNothing()
            .returning({ id: dmsDocumentExpiryLogs.id });

          if (logged && settings.notifyOnExpiry) {
            const recipients = Array.from(
              new Set([doc.uploadedByUserId, ...adminUserIds].filter((x): x is string => Boolean(x))),
            );
            await notificationsRepository.emitForUsers({
              userIds: recipients,
              category: 'documents',
              module: 'documents',
              eventType: diffDays === 0 ? 'document.expired' : 'document.expiring',
              priority: diffDays <= 7 ? 'high' : 'medium',
              severity: diffDays <= 7 ? 'critical' : 'warning',
              title:
                diffDays === 0
                  ? `Document Expiring Today: ${doc.documentNumber}`
                  : `Document Expiring in ${diffDays}d: ${doc.documentNumber}`,
              message: `${doc.title} expires on ${doc.expiryDate}. Please upload a renewed version.`,
              actionPath: '/documents/expiring',
              relatedEntityType: 'dms_document',
              relatedEntityId: doc.id,
              requiredPermission: 'dms.read',
              idempotencyKey: `dms_expiry:${doc.id}:${interval}:${doc.expiryDate}`,
            });
            createdReminders += 1;
          }
          break;
        }
      }
    }

    return { updatedExpired, createdReminders };
  },
};
