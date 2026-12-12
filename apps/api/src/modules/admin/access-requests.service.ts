import { and, desc, eq, gte, ilike, isNull, lt, or, sql } from 'drizzle-orm';
import type {
  AccessRequestItem,
  AdminModuleSettings,
  CreateAccessRequestInput,
  DecideAccessRequestInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  accessRequestGrants,
  accessRequests,
  departments,
  employees,
  permissions,
  roles,
  userRoles,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { findSensitivePermissionsActorLacks } from '../users/role-privileges.guard.js';
import { adminRepository } from './admin.repository.js';

export const DEFAULT_ADMIN_MODULE_SETTINGS: AdminModuleSettings = {
  auditRetentionDays: 365,
  loginHistoryRetentionDays: 180,
  accessRequestRequireCeoForSensitive: true,
  allowSelfServiceAccessRequests: true,
  defaultTemporaryAccessHours: 48,
  enableSecurityAlertEmails: true,
  backupRetentionDays: 90,
};

const ROLE_ALREADY_HELD_MESSAGE =
  'The requester already holds this role. Reject or cancel the request.';

interface AccessRequestMeta {
  actorUserId: string;
  actorRoleCodes: string[];
  actorPermissions?: string[];
  ipAddress: string | null;
  requestId: string;
}

async function userHoldsRole(userId: string, roleId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(and(eq(userRoles.userId, userId), eq(userRoles.roleId, roleId)))
    .limit(1);
  return Boolean(row);
}

export const accessRequestsService = {
  async listRequests(
    query: { page: number; pageSize: number; status?: string; search?: string },
    viewer: { userId: string; canViewAll: boolean },
  ): Promise<{ items: AccessRequestItem[]; totalItems: number }> {
    const db = getDb();
    const conds = [];

    if (!viewer.canViewAll) {
      conds.push(
        or(
          eq(accessRequests.requesterUserId, viewer.userId),
          eq(accessRequests.managerApproverUserId, viewer.userId),
        ),
      );
    }

    if (query.status && query.status !== 'all') {
      conds.push(eq(accessRequests.status, query.status as AccessRequestItem['status']));
    }

    if (query.search) {
      const pat = `%${query.search}%`;
      conds.push(
        or(
          ilike(accessRequests.requestNumber, pat),
          ilike(accessRequests.targetModule, pat),
          ilike(accessRequests.reason, pat),
          ilike(users.fullName, pat),
          ilike(users.email, pat),
        ),
      );
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;

    const [countRow, rows] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(accessRequests)
        .innerJoin(users, eq(accessRequests.requesterUserId, users.id))
        .where(whereClause),
      db
        .select({
          id: accessRequests.id,
          requestNumber: accessRequests.requestNumber,
          requesterUserId: accessRequests.requesterUserId,
          requesterName: users.fullName,
          requesterEmail: users.email,
          requestType: accessRequests.requestType,
          targetModule: accessRequests.targetModule,
          targetPermissionCode: accessRequests.targetPermissionCode,
          targetRoleId: accessRequests.targetRoleId,
          targetRoleName: roles.name,
          targetDepartmentId: accessRequests.targetDepartmentId,
          targetDepartmentName: departments.name,
          reason: accessRequests.reason,
          durationDays: accessRequests.durationDays,
          expiresAt: accessRequests.expiresAt,
          status: accessRequests.status,
          requiresCeoApproval: accessRequests.requiresCeoApproval,
          managerComments: accessRequests.managerComments,
          adminComments: accessRequests.adminComments,
          ceoComments: accessRequests.ceoComments,
          createdAt: accessRequests.createdAt,
          updatedAt: accessRequests.updatedAt,
        })
        .from(accessRequests)
        .innerJoin(users, eq(accessRequests.requesterUserId, users.id))
        .leftJoin(roles, eq(accessRequests.targetRoleId, roles.id))
        .leftJoin(departments, eq(accessRequests.targetDepartmentId, departments.id))
        .where(whereClause)
        .orderBy(desc(accessRequests.createdAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
    ]);

    return {
      items: rows.map((r) => ({
        ...r,
        expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      totalItems: countRow[0]?.count ?? 0,
    };
  },

  async getRequestById(id: string): Promise<AccessRequestItem> {
    const db = getDb();
    const [row] = await db
      .select({
        id: accessRequests.id,
        requestNumber: accessRequests.requestNumber,
        requesterUserId: accessRequests.requesterUserId,
        requesterName: users.fullName,
        requesterEmail: users.email,
        requestType: accessRequests.requestType,
        targetModule: accessRequests.targetModule,
        targetPermissionCode: accessRequests.targetPermissionCode,
        targetRoleId: accessRequests.targetRoleId,
        targetRoleName: roles.name,
        targetDepartmentId: accessRequests.targetDepartmentId,
        targetDepartmentName: departments.name,
        reason: accessRequests.reason,
        durationDays: accessRequests.durationDays,
        expiresAt: accessRequests.expiresAt,
        status: accessRequests.status,
        requiresCeoApproval: accessRequests.requiresCeoApproval,
        managerComments: accessRequests.managerComments,
        adminComments: accessRequests.adminComments,
        ceoComments: accessRequests.ceoComments,
        createdAt: accessRequests.createdAt,
        updatedAt: accessRequests.updatedAt,
      })
      .from(accessRequests)
      .innerJoin(users, eq(accessRequests.requesterUserId, users.id))
      .leftJoin(roles, eq(accessRequests.targetRoleId, roles.id))
      .leftJoin(departments, eq(accessRequests.targetDepartmentId, departments.id))
      .where(eq(accessRequests.id, id))
      .limit(1);

    if (!row) throw new NotFoundError('Access request not found');
    return {
      ...row,
      expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  },

  async createRequest(input: CreateAccessRequestInput, meta: AccessRequestMeta): Promise<AccessRequestItem> {
    const db = getDb();
    const modSettings = await adminRepository
      .getSetting('admin_module_settings', DEFAULT_ADMIN_MODULE_SETTINGS)
      .catch(() => DEFAULT_ADMIN_MODULE_SETTINGS);

    if (!modSettings.allowSelfServiceAccessRequests && !meta.actorRoleCodes.includes('ceo_super_admin')) {
      throw new ForbiddenError('Self-service access requests are currently disabled by administrator');
    }

    let isSensitiveTarget = input.requestType === 'role_change' || input.requestType === 'restricted_report_access';
    if (input.targetPermissionCode) {
      const [perm] = await db
        .select({ isSensitive: permissions.isSensitive })
        .from(permissions)
        .where(eq(permissions.code, input.targetPermissionCode))
        .limit(1);
      if (perm?.isSensitive) isSensitiveTarget = true;
    }
    if (input.targetRoleId) {
      const [role] = await db
        .select({ code: roles.code, hierarchyLevel: roles.hierarchyLevel })
        .from(roles)
        .where(eq(roles.id, input.targetRoleId))
        .limit(1);
      if (!role) throw new BadRequestError('Selected target role does not exist');
      if (await userHoldsRole(meta.actorUserId, input.targetRoleId)) {
        throw new ConflictError('You already hold this role');
      }
      if (role.code === 'ceo_super_admin' || role.hierarchyLevel >= 90) {
        isSensitiveTarget = true;
      }
    }

    const [emp] = await db
      .select({ id: employees.id, reportingManagerId: employees.reportingManagerId })
      .from(employees)
      .where(and(eq(employees.userId, meta.actorUserId), isNull(employees.deletedAt)))
      .limit(1);

    let managerUserId: string | null = null;
    if (emp?.reportingManagerId) {
      const [mgr] = await db
        .select({ userId: employees.userId })
        .from(employees)
        .where(eq(employees.id, emp.reportingManagerId))
        .limit(1);
      managerUserId = mgr?.userId ?? null;
    }

    const requiresCeoApproval = Boolean(
      isSensitiveTarget && modSettings.accessRequestRequireCeoForSensitive,
    );
    const initialStatus = managerUserId ? 'pending_manager' : 'pending_admin';
    const requestNumber = `AR-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const [created] = await db
      .insert(accessRequests)
      .values({
        requestNumber,
        requesterUserId: meta.actorUserId,
        requesterEmployeeId: emp?.id ?? null,
        requestType: input.requestType,
        targetModule: input.targetModule,
        targetPermissionCode: input.targetPermissionCode?.trim() || null,
        targetRoleId: input.targetRoleId ?? null,
        targetDepartmentId: input.targetDepartmentId ?? null,
        reason: input.reason,
        durationDays: input.durationDays ?? null,
        status: initialStatus,
        requiresCeoApproval,
        managerApproverUserId: managerUserId,
      })
      .returning({ id: accessRequests.id });

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'access_requests.create',
      entityType: 'access_request',
      entityId: created!.id,
      afterData: { requestNumber, initialStatus, requiresCeoApproval },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    void dispatchDomainEvent({
      module: 'system',
      eventType: 'access_request.submitted',
      priority: requiresCeoApproval ? 'high' : 'normal',
      title: `New Access Request ${requestNumber}`,
      message: `Access request for ${input.targetModule} (${input.requestType}) is awaiting ${initialStatus === 'pending_manager' ? 'Manager' : 'Admin'} review.`,
      actionPath: '/admin/access-requests',
      relatedEntityType: 'access_request',
      relatedEntityId: created!.id,
      requiredPermission: 'access_requests.approve',
    }).catch(() => {});

    return this.getRequestById(created!.id);
  },

  async activateGrantInternal(reqId: string): Promise<void> {
    const db = getDb();
    const [reqRow] = await db
      .select()
      .from(accessRequests)
      .where(eq(accessRequests.id, reqId))
      .limit(1);
    if (!reqRow) return;

    const now = new Date();
    const expiresAt =
      reqRow.durationDays && reqRow.durationDays > 0
        ? new Date(now.getTime() + reqRow.durationDays * 24 * 60 * 60 * 1000)
        : null;

    await db.transaction(async (tx) => {
      if (reqRow.targetRoleId) {
        // A grant must own the role it removes at expiry, so it cannot stand on a role already held.
        const added = await tx
          .insert(userRoles)
          .values({ userId: reqRow.requesterUserId, roleId: reqRow.targetRoleId })
          .onConflictDoNothing()
          .returning({ roleId: userRoles.roleId });
        if (added.length === 0) throw new ConflictError(ROLE_ALREADY_HELD_MESSAGE);
      }

      await tx.insert(accessRequestGrants).values({
        accessRequestId: reqRow.id,
        userId: reqRow.requesterUserId,
        grantedRoleId: reqRow.targetRoleId ?? null,
        grantedPermissionCode: reqRow.targetPermissionCode ?? null,
        isActive: true,
        expiresAt,
      });

      await tx
        .update(accessRequests)
        .set({
          status: 'approved',
          grantedAt: now,
          expiresAt,
          updatedAt: now,
        })
        .where(eq(accessRequests.id, reqId));
    });
  },

  async decideRequest(
    id: string,
    stage: 'manager' | 'admin' | 'ceo',
    input: DecideAccessRequestInput,
    meta: AccessRequestMeta,
  ): Promise<AccessRequestItem> {
    const existing = await this.getRequestById(id);
    if (existing.requesterUserId === meta.actorUserId) {
      throw new ForbiddenError('Self-approval of access requests is prohibited');
    }

    const isSuperAdmin = meta.actorRoleCodes.includes('ceo_super_admin');
    const db = getDb();
    const now = new Date();

    if (
      input.decision === 'approve' &&
      existing.targetRoleId &&
      (await userHoldsRole(existing.requesterUserId, existing.targetRoleId))
    ) {
      throw new ConflictError(ROLE_ALREADY_HELD_MESSAGE);
    }

    if (stage === 'manager') {
      const [rawApprover] = await db
        .select({ managerApproverUserId: accessRequests.managerApproverUserId })
        .from(accessRequests)
        .where(eq(accessRequests.id, id))
        .limit(1);
      const assignedManagerId = rawApprover?.managerApproverUserId ?? null;
      const canActAsManager =
        isSuperAdmin ||
        (meta.actorPermissions?.includes('access_requests.approve') ?? false) ||
        (assignedManagerId !== null && assignedManagerId === meta.actorUserId);
      if (!canActAsManager) {
        throw new ForbiddenError('Only the designated reporting manager or an authorized approver can decide this stage');
      }
      if (existing.status !== 'pending_manager') {
        throw new BadRequestError('Request is not awaiting manager approval');
      }
      const nextStatus = input.decision === 'approve' ? 'pending_admin' : 'rejected';
      await db
        .update(accessRequests)
        .set({
          status: nextStatus,
          managerApproverUserId: meta.actorUserId,
          managerDecidedAt: now,
          managerComments: input.comments || null,
          updatedAt: now,
        })
        .where(eq(accessRequests.id, id));
    } else if (stage === 'admin') {
      if (
        existing.status !== 'pending_admin' &&
        !(isSuperAdmin && existing.status === 'pending_manager')
      ) {
        throw new BadRequestError('Request is not awaiting administrator review');
      }

      if (input.decision === 'reject') {
        await db
          .update(accessRequests)
          .set({
            status: 'rejected',
            adminDeciderUserId: meta.actorUserId,
            adminDecidedAt: now,
            adminComments: input.comments || null,
            updatedAt: now,
          })
          .where(eq(accessRequests.id, id));
      } else if (
        !isSuperAdmin &&
        (existing.requiresCeoApproval ||
          (existing.targetRoleId !== null &&
            (
              await findSensitivePermissionsActorLacks(
                [existing.targetRoleId],
                meta.actorPermissions ?? [],
              )
            ).length > 0))
      ) {
        await db
          .update(accessRequests)
          .set({
            status: 'pending_ceo',
            adminDeciderUserId: meta.actorUserId,
            adminDecidedAt: now,
            adminComments: input.comments || null,
            updatedAt: now,
          })
          .where(eq(accessRequests.id, id));
      } else {
        await db
          .update(accessRequests)
          .set({
            adminDeciderUserId: meta.actorUserId,
            adminDecidedAt: now,
            adminComments: input.comments || null,
            updatedAt: now,
          })
          .where(eq(accessRequests.id, id));
        await this.activateGrantInternal(id);
      }
    } else {
      if (!isSuperAdmin) {
        throw new ForbiddenError('Final stage approval requires CEO / Super Admin clearance');
      }
      if (existing.status !== 'pending_ceo' && existing.status !== 'pending_admin') {
        throw new BadRequestError('Request is not awaiting CEO approval');
      }
      if (input.decision === 'reject') {
        await db
          .update(accessRequests)
          .set({
            status: 'rejected',
            ceoDeciderUserId: meta.actorUserId,
            ceoDecidedAt: now,
            ceoComments: input.comments || null,
            updatedAt: now,
          })
          .where(eq(accessRequests.id, id));
      } else {
        await db
          .update(accessRequests)
          .set({
            ceoDeciderUserId: meta.actorUserId,
            ceoDecidedAt: now,
            ceoComments: input.comments || null,
            updatedAt: now,
          })
          .where(eq(accessRequests.id, id));
        await this.activateGrantInternal(id);
      }
    }

    const updated = await this.getRequestById(id);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `access_requests.${stage}_${input.decision}`,
      entityType: 'access_request',
      entityId: id,
      beforeData: { status: existing.status },
      afterData: { status: updated.status, comments: input.comments },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  async cancelRequest(id: string, meta: AccessRequestMeta): Promise<AccessRequestItem> {
    const existing = await this.getRequestById(id);
    if (
      existing.requesterUserId !== meta.actorUserId &&
      !meta.actorRoleCodes.includes('ceo_super_admin')
    ) {
      throw new ForbiddenError('Only the requester or CEO can cancel this request');
    }
    if (existing.status === 'approved' || existing.status === 'rejected' || existing.status === 'expired') {
      throw new BadRequestError('Finalized requests cannot be cancelled');
    }

    const db = getDb();
    await db
      .update(accessRequests)
      .set({ status: 'cancelled', updatedAt: new Date() })
      .where(eq(accessRequests.id, id));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'access_requests.cancel',
      entityType: 'access_request',
      entityId: id,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return this.getRequestById(id);
  },

  async expireTemporaryAccessGrants(): Promise<number> {
    const db = getDb();
    const now = new Date();
    const expiredGrants = await db
      .select()
      .from(accessRequestGrants)
      .where(
        and(
          eq(accessRequestGrants.isActive, true),
          isNull(accessRequestGrants.revokedAt),
          lt(accessRequestGrants.expiresAt, now),
        ),
      );

    for (const grant of expiredGrants) {
      await db
        .update(accessRequestGrants)
        .set({ isActive: false, revokedAt: now })
        .where(eq(accessRequestGrants.id, grant.id));

      if (grant.grantedRoleId) {
        await db
          .delete(userRoles)
          .where(
            and(
              eq(userRoles.userId, grant.userId),
              eq(userRoles.roleId, grant.grantedRoleId),
              // Older grants could be given to someone who already held the role: that row predates the grant.
              gte(userRoles.assignedAt, grant.createdAt),
            ),
          );
      }

      await db
        .update(accessRequests)
        .set({ status: 'expired', revokedAt: now, updatedAt: now })
        .where(eq(accessRequests.id, grant.accessRequestId));

      await recordAuditEvent({
        actorUserId: null,
        action: 'access_requests.expired',
        entityType: 'access_request',
        entityId: grant.accessRequestId,
        afterData: { userId: grant.userId, grantedRoleId: grant.grantedRoleId },
      });
    }

    return expiredGrants.length;
  },
};
