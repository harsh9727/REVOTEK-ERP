import { eq } from 'drizzle-orm';
import type {
  AddEmployeeRequestCommentInput,
  CreateAnnouncementInput,
  CreateEmployeeRequestInput,
  EmployeeRequestDetailBundle,
  ListAnnouncementsQuery,
  ListEmployeeRequestsQuery,
  ReviewEmployeeRequestInput,
  UpdateAnnouncementInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { employees, mediaAssets } from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { hrRepository } from '../hr/hr.repository.js';
import { assertNotSelfApproval, resolveHrAccessScope } from '../hr/hr.scope.js';
import { essRepository } from './ess.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function isHrRequestAdmin(auth: AuthContext): boolean {
  const roleCodes = new Set(auth.roles.map((r) => r.code));
  const perms = new Set(auth.permissions);
  return (
    perms.has('*') ||
    roleCodes.has('ceo_super_admin') ||
    roleCodes.has('hr_manager') ||
    roleCodes.has('hr_executive') ||
    perms.has('employees.update') ||
    perms.has('hr.settings.update')
  );
}

function isAnnouncementAdmin(auth: AuthContext): boolean {
  const roleCodes = new Set(auth.roles.map((r) => r.code));
  const perms = new Set(auth.permissions);
  return (
    perms.has('*') ||
    roleCodes.has('ceo_super_admin') ||
    roleCodes.has('system_admin') ||
    roleCodes.has('hr_manager') ||
    perms.has('employees.update') ||
    perms.has('hr.settings.update') ||
    perms.has('notifications.manage')
  );
}

async function assertMediaOwnedOrAdmin(
  mediaAssetId: string | null | undefined,
  actorUserId: string,
  allowAdmin: boolean,
): Promise<void> {
  if (!mediaAssetId) return;
  const db = getDb();
  const [asset] = await db
    .select({ id: mediaAssets.id, ownerUserId: mediaAssets.ownerUserId })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, mediaAssetId))
    .limit(1);
  if (!asset) {
    throw new BadRequestError('Referenced media attachment does not exist.');
  }
  if (!allowAdmin && asset.ownerUserId !== actorUserId) {
    throw new ForbiddenError('You can only attach files uploaded by your account.');
  }
}

export const essService = {
  // -------- Employee Requests --------
  async listEmployeeRequests(query: ListEmployeeRequestsQuery, auth: AuthContext) {
    const canManageAll = isHrRequestAdmin(auth);
    if (query.scope === 'all' && canManageAll) {
      const { items, totalItems } = await essRepository.listRequests({
        query,
        onlyEmployeeId: null,
      });
      return {
        items,
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems,
          totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
        },
      };
    }

    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      return {
        items: [],
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: 0,
          totalPages: 1,
        },
      };
    }

    const { items, totalItems } = await essRepository.listRequests({
      query,
      onlyEmployeeId: emp.id,
    });
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async createEmployeeRequest(
    input: CreateEmployeeRequestInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    if (!emp) {
      throw new NotFoundError('No linked active employee record found for your user account.');
    }

    await assertMediaOwnedOrAdmin(input.attachmentMediaId, auth.user.id, isHrRequestAdmin(auth));

    const created = await essRepository.createRequest({
      employeeId: emp.id,
      userId: auth.user.id,
      data: input,
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.request_create',
      entityType: 'employee_request',
      entityId: created.id,
      afterData: {
        requestNumber: created.requestNumber,
        category: created.category,
        subject: created.subject,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return created;
  },

  async getEmployeeRequestDetail(
    requestId: string,
    auth: AuthContext,
  ): Promise<EmployeeRequestDetailBundle> {
    const request = await essRepository.findRequestById(requestId);
    if (!request) {
      throw new NotFoundError('Employee request not found.');
    }

    const canAdmin = isHrRequestAdmin(auth);
    const scope = await resolveHrAccessScope(auth);
    if (!canAdmin && request.userId !== auth.user.id && request.employeeId !== scope.ownEmployeeId) {
      throw new ForbiddenError('You can only view your own employee requests.');
    }

    const comments = await essRepository.listRequestComments(requestId);
    return { request, comments };
  },

  async addEmployeeRequestComment(
    requestId: string,
    input: AddEmployeeRequestCommentInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    const existing = await essRepository.findRequestById(requestId);
    if (!existing) {
      throw new NotFoundError('Employee request not found.');
    }

    const canAdmin = isHrRequestAdmin(auth);
    const scope = await resolveHrAccessScope(auth);
    if (
      !canAdmin &&
      existing.userId !== auth.user.id &&
      existing.employeeId !== scope.ownEmployeeId
    ) {
      throw new ForbiddenError('You can only comment on your own requests.');
    }

    if (
      !canAdmin &&
      ['cancelled', 'rejected', 'resolved'].includes(existing.status)
    ) {
      throw new ConflictError('Comments are closed for finalized employee requests.');
    }

    await assertMediaOwnedOrAdmin(input.attachmentMediaId, auth.user.id, canAdmin);

    const comment = await essRepository.addRequestComment({
      requestId,
      authorUserId: auth.user.id,
      message: input.message,
      attachmentMediaId: input.attachmentMediaId ?? null,
    });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.request_comment',
      entityType: 'employee_request',
      entityId: requestId,
      afterData: { commentId: comment.id },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return comment;
  },

  async cancelEmployeeRequest(requestId: string, meta: ActorMeta, auth: AuthContext) {
    const existing = await essRepository.findRequestById(requestId);
    if (!existing) {
      throw new NotFoundError('Employee request not found.');
    }

    const scope = await resolveHrAccessScope(auth);
    if (existing.userId !== auth.user.id && existing.employeeId !== scope.ownEmployeeId) {
      throw new ForbiddenError('You can only cancel your own requests.');
    }

    const cancelled = await essRepository.cancelRequest(requestId, meta.actorUserId);
    if (!cancelled) {
      throw new ConflictError('Only pending or in-review requests can be cancelled.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.request_cancel',
      entityType: 'employee_request',
      entityId: requestId,
      afterData: { status: cancelled.status },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return cancelled;
  },

  async reviewEmployeeRequest(
    requestId: string,
    input: ReviewEmployeeRequestInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    if (!isHrRequestAdmin(auth)) {
      throw new ForbiddenError('Only HR administrators can review employee requests.');
    }

    const existing = await essRepository.findRequestById(requestId);
    if (!existing) {
      throw new NotFoundError('Employee request not found.');
    }

    assertNotSelfApproval(auth, existing.userId, 'employee request');

    if (existing.status === 'cancelled') {
      throw new ConflictError('Cannot review a cancelled employee request.');
    }

    const updated = await essRepository.reviewRequest(requestId, input, meta.actorUserId);
    if (!updated) {
      throw new NotFoundError('Employee request not found.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `ess.request_${input.status}`,
      entityType: 'employee_request',
      entityId: requestId,
      afterData: {
        status: updated.status,
        hrRemarks: updated.hrRemarks,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  // -------- Company Announcements --------
  async listAnnouncements(query: ListAnnouncementsQuery, auth: AuthContext) {
    const canManage = isAnnouncementAdmin(auth);
    const isManageMode = query.scope === 'manage';
    if (isManageMode && !canManage) {
      throw new ForbiddenError('Only HR or Admin administrators can manage announcements.');
    }

    const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
    const roleCodes = auth.roles.map((r) => r.code);

    const { items, totalItems, unreadCount } = await essRepository.listAnnouncements({
      query,
      userId: auth.user.id,
      userDepartmentId: emp?.departmentId ?? null,
      roleCodes,
      isManageMode,
    });

    return {
      items,
      unreadCount,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async getAnnouncementDetail(announcementId: string, auth: AuthContext) {
    const item = await essRepository.findAnnouncementById(announcementId, auth.user.id);
    if (!item) {
      throw new NotFoundError('Announcement not found.');
    }

    const canManage = isAnnouncementAdmin(auth);
    if (!canManage) {
      const now = Date.now();
      const publishedOk =
        item.status === 'published' &&
        (!item.publishedAt || new Date(item.publishedAt).getTime() <= now) &&
        (!item.expiresAt || new Date(item.expiresAt).getTime() > now);
      if (!publishedOk) {
        throw new NotFoundError('Announcement not found.');
      }

      const emp = await hrRepository.findEmployeeByUserId(auth.user.id);
      if (item.targetDepartmentId && item.targetDepartmentId !== emp?.departmentId) {
        throw new ForbiddenError('This announcement is restricted to another department.');
      }
      if (
        item.targetRoleCode &&
        !auth.roles.some((r) => r.code === item.targetRoleCode)
      ) {
        throw new ForbiddenError('This announcement is restricted to another role.');
      }
    }

    return item;
  },

  async markAnnouncementRead(announcementId: string, auth: AuthContext) {
    await this.getAnnouncementDetail(announcementId, auth);
    return essRepository.markAnnouncementRead(announcementId, auth.user.id);
  },

  async createAnnouncement(
    input: CreateAnnouncementInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    if (!isAnnouncementAdmin(auth)) {
      throw new ForbiddenError('Only HR or Admin administrators can create announcements.');
    }

    await assertMediaOwnedOrAdmin(input.attachmentMediaId, auth.user.id, true);
    const created = await essRepository.createAnnouncement(input, meta.actorUserId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: input.publishNow ? 'ess.announcement_create_publish' : 'ess.announcement_create',
      entityType: 'company_announcement',
      entityId: created.id,
      afterData: { title: created.title, status: created.status, category: created.category },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return created;
  },

  async updateAnnouncement(
    announcementId: string,
    input: UpdateAnnouncementInput,
    meta: ActorMeta,
    auth: AuthContext,
  ) {
    if (!isAnnouncementAdmin(auth)) {
      throw new ForbiddenError('Only HR or Admin administrators can update announcements.');
    }

    const updated = await essRepository.updateAnnouncement(
      announcementId,
      input,
      meta.actorUserId,
    );
    if (!updated) {
      throw new NotFoundError('Announcement not found.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.announcement_update',
      entityType: 'company_announcement',
      entityId: announcementId,
      afterData: { title: updated.title, category: updated.category },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  async publishAnnouncement(announcementId: string, meta: ActorMeta, auth: AuthContext) {
    if (!isAnnouncementAdmin(auth)) {
      throw new ForbiddenError('Only HR or Admin administrators can publish announcements.');
    }

    const updated = await essRepository.setAnnouncementStatus(
      announcementId,
      'published',
      meta.actorUserId,
    );
    if (!updated) {
      throw new NotFoundError('Announcement not found.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.announcement_publish',
      entityType: 'company_announcement',
      entityId: announcementId,
      afterData: { status: updated.status, publishedAt: updated.publishedAt },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  async archiveAnnouncement(announcementId: string, meta: ActorMeta, auth: AuthContext) {
    if (!isAnnouncementAdmin(auth)) {
      throw new ForbiddenError('Only HR or Admin administrators can archive announcements.');
    }

    const updated = await essRepository.setAnnouncementStatus(
      announcementId,
      'archived',
      meta.actorUserId,
    );
    if (!updated) {
      throw new NotFoundError('Announcement not found.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'ess.announcement_archive',
      entityType: 'company_announcement',
      entityId: announcementId,
      afterData: { status: updated.status },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },
};

export { employees };
