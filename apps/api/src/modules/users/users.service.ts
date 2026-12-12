import ExcelJS from 'exceljs';
import type {
  AdminResetPasswordInput,
  CreateUserInput,
  ListUsersQuery,
  PaginationMeta,
  UpdateUserInput,
  UserListItem,
} from '@revotek/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { isSmtpConfigured, sendMailMessage } from '../../shared/mail/mailer.js';
import { escapeCsvCell } from '../../shared/utils/csv.js';
import { escapeHtml } from '../../shared/utils/html.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { adminSecurityService } from '../admin/admin-security.service.js';
import { hashPassword } from '../auth/password.js';
import { findSensitivePermissionsActorLacks } from './role-privileges.guard.js';
import { usersRepository } from './users.repository.js';

export interface UserActorMeta {
  actorUserId: string;
  actorRoleCodes?: string[];
  actorPermissions?: string[];
  ipAddress: string | null;
  requestId: string;
}

async function assertSuperAdminHierarchyGuard(params: {
  meta: UserActorMeta;
  targetUser?: UserListItem;
  targetRoleIds?: string[];
  nextStatus?: string;
  isArchive?: boolean;
}) {
  const { meta, targetUser, targetRoleIds, nextStatus, isArchive } = params;
  const isActorSuperAdmin = (meta.actorRoleCodes ?? []).includes('ceo_super_admin');

  const existingIsSuperAdmin =
    targetUser?.roles.some((r) => r.code === 'ceo_super_admin') ?? false;

  let nextIncludesSuperAdmin = existingIsSuperAdmin;
  if (targetRoleIds) {
    const codes = await usersRepository.getRoleCodesByIds(targetRoleIds);
    nextIncludesSuperAdmin = codes.includes('ceo_super_admin');
  }

  if ((existingIsSuperAdmin || nextIncludesSuperAdmin) && !isActorSuperAdmin) {
    await usersRepository.logSecurityEvent({
      eventType: 'role_escalation_blocked',
      severity: 'high',
      userId: meta.actorUserId,
      ipAddress: meta.ipAddress,
      description: 'Non-Super-Admin attempted to assign or modify a CEO / Super Admin user or role.',
      metadataJson: { targetUserId: targetUser?.id ?? null, targetRoleIds },
    });
    throw new ForbiddenError('Only CEO / Super Admin can assign or modify Super Admin accounts.');
  }

  if (targetUser && targetRoleIds && targetUser.id === meta.actorUserId) {
    const currentSet = new Set(targetUser.roles.map((r) => r.id));
    const nextSet = new Set(targetRoleIds);
    const same =
      currentSet.size === nextSet.size && [...currentSet].every((id) => nextSet.has(id));
    if (!same) {
      throw new BadRequestError('You cannot modify your own assigned roles.');
    }
  }

  if (existingIsSuperAdmin) {
    const strippingSuperAdmin = targetRoleIds ? !nextIncludesSuperAdmin : false;
    const disabling = isArchive || (nextStatus !== undefined && nextStatus !== 'active');
    if (strippingSuperAdmin || disabling) {
      const remaining = await usersRepository.countActiveSuperAdmins(targetUser!.id);
      if (remaining === 0) {
        throw new BadRequestError(
          'Cannot deactivate or remove the last active CEO / Super Admin account.',
        );
      }
    }
  }
}

/** Stops an administrator from reaching permissions they do not hold through another account. */
async function assertActorHoldsRolePrivileges(
  meta: UserActorMeta,
  roleIds: string[],
  action: 'assign_role' | 'reset_password',
  targetUserId: string | null,
) {
  if (roleIds.length === 0 || (meta.actorRoleCodes ?? []).includes('ceo_super_admin')) return;
  const missing = await findSensitivePermissionsActorLacks(roleIds, meta.actorPermissions ?? []);
  if (missing.length === 0) return;

  await usersRepository.logSecurityEvent({
    eventType: 'role_escalation_blocked',
    severity: 'high',
    userId: meta.actorUserId,
    ipAddress: meta.ipAddress,
    description:
      action === 'assign_role'
        ? 'Attempt to assign a role with sensitive permissions the administrator does not hold.'
        : 'Attempt to reset the password of an account with sensitive permissions the administrator does not hold.',
    metadataJson: { targetUserId, targetRoleIds: roleIds, missingPermissions: missing },
  });
  throw new ForbiddenError(
    action === 'assign_role'
      ? `Only CEO / Super Admin can assign this role: it includes "${missing[0]}", which you do not hold.`
      : 'Only CEO / Super Admin can reset this password. The user can also use Forgot Password on the sign-in page.',
  );
}

export const usersService = {
  async listUsers(
    query: ListUsersQuery,
  ): Promise<{ items: UserListItem[]; pagination: PaginationMeta }> {
    const { items, totalItems } = await usersRepository.list(query);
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

  async listUnlinkedEmployees() {
    return usersRepository.listUnlinkedEmployees();
  },

  async getUserById(userId: string, includeArchived = false): Promise<UserListItem> {
    const user = await usersRepository.findById(userId, includeArchived);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return user;
  },

  async createUser(input: CreateUserInput, meta: UserActorMeta): Promise<UserListItem> {
    const duplicate = await usersRepository.emailExists(input.email);
    if (duplicate) {
      throw new ConflictError('A user with this email address already exists');
    }

    if (input.username && (await usersRepository.usernameExists(input.username))) {
      throw new ConflictError('A user with this username already exists');
    }

    const validRoleCount = await usersRepository.countValidRoles(input.roleIds);
    if (validRoleCount !== input.roleIds.length) {
      throw new BadRequestError('One or more selected roles are invalid or inactive');
    }

    await assertSuperAdminHierarchyGuard({
      meta,
      targetRoleIds: input.roleIds,
    });
    await assertActorHoldsRolePrivileges(meta, input.roleIds, 'assign_role', null);
    await adminSecurityService.assertPasswordMeetsPolicy(input.password);

    const passwordHash = await hashPassword(input.password);
    const createdId = await usersRepository.createUserWithRoles({
      email: input.email,
      username: input.username ? input.username : null,
      fullName: input.fullName,
      phone: input.phone ? input.phone : null,
      passwordHash,
      status: input.sendInvitation && input.status === 'active' ? 'invited' : input.status,
      // Someone else chose this password, so an invited user replaces it at the first sign-in.
      mustChangePassword: input.sendInvitation || input.mustChangePassword,
      roleIds: input.roleIds,
      employeeId: input.employeeId ?? null,
      invitedAt: input.sendInvitation ? new Date() : null,
      invitedByUserId: input.sendInvitation ? meta.actorUserId : null,
      actorUserId: meta.actorUserId,
    });

    if (input.sendInvitation) {
      await this.dispatchInvitationInternal(createdId, input.email, input.fullName, meta.actorUserId);
    }

    const created = await this.getUserById(createdId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.create',
      entityType: 'user',
      entityId: createdId,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return created;
  },

  async updateUser(
    userId: string,
    input: UpdateUserInput,
    meta: UserActorMeta,
  ): Promise<UserListItem> {
    const existing = await this.getUserById(userId);

    if (userId === meta.actorUserId && input.status && input.status !== 'active') {
      throw new BadRequestError('You cannot deactivate, suspend, or lock your own active account');
    }

    if (input.username && (await usersRepository.usernameExists(input.username, userId))) {
      throw new ConflictError('A user with this username already exists');
    }

    if (input.roleIds) {
      const validRoleCount = await usersRepository.countValidRoles(input.roleIds);
      if (validRoleCount !== input.roleIds.length) {
        throw new BadRequestError('One or more selected roles are invalid or inactive');
      }
    }

    await assertSuperAdminHierarchyGuard({
      meta,
      targetUser: existing,
      targetRoleIds: input.roleIds,
      nextStatus: input.status,
    });
    const addedRoleIds = (input.roleIds ?? []).filter(
      (id) => !existing.roles.some((r) => r.id === id),
    );
    await assertActorHoldsRolePrivileges(meta, addedRoleIds, 'assign_role', userId);

    const roleChanged = Boolean(
      input.roleIds &&
        (input.roleIds.length !== existing.roles.length ||
          !input.roleIds.every((id) => existing.roles.some((r) => r.id === id))),
    );
    const becomingInactive = input.status !== undefined && input.status !== 'active';
    const revokeSessions = becomingInactive || roleChanged || input.mustChangePassword === true;

    await usersRepository.updateUserWithRoles(userId, {
      ...input,
      username: input.username === '' ? null : input.username,
      clearLockout: input.status === 'active' && existing.status === 'locked',
      actorUserId: meta.actorUserId,
      revokeSessions,
      revokeReason: roleChanged
        ? 'Roles updated by administrator'
        : becomingInactive
          ? `Account status changed to ${input.status}`
          : 'Password change required',
    });

    const updated = await this.getUserById(userId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.update',
      entityType: 'user',
      entityId: userId,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },

  async unlockUser(userId: string, meta: UserActorMeta): Promise<UserListItem> {
    const existing = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing });

    await usersRepository.updateUserWithRoles(userId, {
      status: 'active',
      clearLockout: true,
      actorUserId: meta.actorUserId,
    });

    const updated = await this.getUserById(userId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.unlock',
      entityType: 'user',
      entityId: userId,
      beforeData: { status: existing.status, failedLoginAttempts: existing.failedLoginAttempts },
      afterData: { status: 'active', failedLoginAttempts: 0 },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async suspendUser(userId: string, reason: string, meta: UserActorMeta): Promise<UserListItem> {
    if (userId === meta.actorUserId) {
      throw new BadRequestError('You cannot suspend your own active account');
    }
    const existing = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing, nextStatus: 'suspended' });

    await usersRepository.updateUserWithRoles(userId, {
      status: 'suspended',
      suspendedReason: reason,
      actorUserId: meta.actorUserId,
      revokeSessions: true,
      revokeReason: `Account suspended: ${reason.slice(0, 80)}`,
    });

    const updated = await this.getUserById(userId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.suspend',
      entityType: 'user',
      entityId: userId,
      afterData: { reason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async reactivateUser(userId: string, meta: UserActorMeta): Promise<UserListItem> {
    const existing = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing });

    await usersRepository.updateUserWithRoles(userId, {
      status: 'active',
      suspendedReason: null,
      clearLockout: true,
      actorUserId: meta.actorUserId,
    });

    const updated = await this.getUserById(userId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.reactivate',
      entityType: 'user',
      entityId: userId,
      beforeData: { status: existing.status },
      afterData: { status: 'active' },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveUser(userId: string, meta: UserActorMeta): Promise<void> {
    if (userId === meta.actorUserId) {
      throw new BadRequestError('You cannot archive your own active account');
    }

    const existing = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing, isArchive: true });

    await usersRepository.archiveUser(userId, meta.actorUserId);

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.archive',
      entityType: 'user',
      entityId: userId,
      beforeData: existing,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async restoreUser(userId: string, meta: UserActorMeta): Promise<UserListItem> {
    const existing = await this.getUserById(userId, true);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing });

    await usersRepository.restoreUser(userId, meta.actorUserId);
    const updated = await this.getUserById(userId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.restore',
      entityType: 'user',
      entityId: userId,
      afterData: { status: 'active' },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async resetUserPassword(
    userId: string,
    input: AdminResetPasswordInput,
    meta: UserActorMeta,
  ): Promise<void> {
    const existing = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: existing });
    await assertActorHoldsRolePrivileges(
      meta,
      existing.roles.map((r) => r.id),
      'reset_password',
      userId,
    );
    await adminSecurityService.assertPasswordMeetsPolicy(input.newPassword);

    const passwordHash = await hashPassword(input.newPassword);
    await usersRepository.resetPassword(
      userId,
      passwordHash,
      input.mustChangePassword,
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.reset_password',
      entityType: 'user',
      entityId: userId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async dispatchInvitationInternal(
    userId: string,
    email: string,
    fullName: string,
    actorUserId: string,
  ): Promise<{ emailSent: boolean; expiresAt: string }> {
    const { rawToken, tokenHash } = usersRepository.generateInviteToken();
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
    await usersRepository.createInvitationRecord(userId, email, tokenHash, expiresAt, actorUserId);

    let emailSent = false;
    if (isSmtpConfigured()) {
      try {
        await sendMailMessage({
          to: email,
          subject: 'Revotek Elevators ERP — Your Account Invitation',
          text: `Hello ${fullName},\n\nAn ERP account has been provisioned for you on Revotek Elevators ERP.\nInvitation Reference: ${rawToken.slice(0, 12)}\nPlease sign in using your email (${email}) and reset your password upon first login.\n\nThis invitation expires at ${expiresAt.toISOString()}.`,
          html: `<p>Hello <strong>${escapeHtml(fullName)}</strong>,</p><p>Your ERP account has been provisioned on <strong>Revotek Elevators ERP</strong>.</p><p>Login Email: <code>${escapeHtml(email)}</code><br/>Invitation Reference: <code>${escapeHtml(rawToken.slice(0, 12))}</code></p><p>This invitation is valid for 72 hours.</p>`,
        });
        emailSent = true;
      } catch {
        emailSent = false;
      }
    }

    return { emailSent, expiresAt: expiresAt.toISOString() };
  },

  async sendInvitation(userId: string, meta: UserActorMeta) {
    const user = await this.getUserById(userId);
    const res = await this.dispatchInvitationInternal(
      user.id,
      user.email,
      user.fullName,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.invite',
      entityType: 'user',
      entityId: user.id,
      afterData: { email: user.email, emailSent: res.emailSent },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  async revokeInvitation(userId: string, meta: UserActorMeta) {
    const user = await this.getUserById(userId);
    const count = await usersRepository.revokePendingInvitations(user.id);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.invite.revoke',
      entityType: 'user',
      entityId: user.id,
      afterData: { revokedInvitations: count },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return { revoked: count };
  },

  async revokeSessions(userId: string, meta: UserActorMeta) {
    const user = await this.getUserById(userId);
    await assertSuperAdminHierarchyGuard({ meta, targetUser: user });

    const count = await usersRepository.revokeAllUserSessions(
      user.id,
      meta.actorUserId,
      'Revoked by administrator',
      user.email,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'users.sessions.revoke',
      entityType: 'user',
      entityId: user.id,
      afterData: { sessionsRevoked: count },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return { revokedCount: count };
  },

  async getUserSessions(userId: string) {
    await this.getUserById(userId, true);
    return usersRepository.listUserSessions(userId);
  },

  async getUserLoginHistory(userId: string) {
    await this.getUserById(userId, true);
    return usersRepository.listUserLoginHistory(userId);
  },

  async getUserActivity(userId: string) {
    await this.getUserById(userId, true);
    return usersRepository.listUserActivity(userId);
  },

  async exportUsers(
    query: ListUsersQuery,
    format: 'csv' | 'xlsx',
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const { items } = await usersRepository.list({ ...query, page: 1, pageSize: 200 });
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const headers = ['Full Name', 'Email', 'Username', 'Phone', 'Roles', 'Department', 'Employee Code', 'Status', 'Last Login'];
      const lines = items.map((u) =>
        [
          u.fullName,
          u.email,
          u.username ?? '',
          u.phone ?? '',
          u.roles.map((r) => r.name).join('; '),
          u.departmentName ?? '',
          u.employeeCode ?? '',
          u.status,
          u.lastLoginAt ?? '',
        ]
          .map(escapeCsvCell)
          .join(','),
      );
      return {
        buffer: Buffer.from(`\uFEFF${[headers.join(','), ...lines].join('\r\n')}\r\n`, 'utf8'),
        mimeType: 'text/csv; charset=utf-8',
        fileName: `revotek_users_${stamp}.csv`,
      };
    }

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('ERP Users', { views: [{ state: 'frozen', ySplit: 1 }] });
    const headerRow = ws.addRow(['Full Name', 'Email', 'Username', 'Phone', 'Roles', 'Department', 'Employee Code', 'Status', 'Last Login']);
    headerRow.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123B70' } };
    });
    for (const u of items) {
      ws.addRow([
        u.fullName,
        u.email,
        u.username ?? '—',
        u.phone ?? '—',
        u.roles.map((r) => r.name).join(', '),
        u.departmentName ?? '—',
        u.employeeCode ?? '—',
        u.status.toUpperCase(),
        u.lastLoginAt ? new Date(u.lastLoginAt).toISOString().slice(0, 16) : 'Never',
      ]);
    }
    const buf = await wb.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(buf),
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `revotek_users_${stamp}.xlsx`,
    };
  },
};
