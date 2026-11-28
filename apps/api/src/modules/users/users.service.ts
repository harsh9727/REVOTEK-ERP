import type {
  AdminResetPasswordInput,
  CreateUserInput,
  ListUsersQuery,
  PaginationMeta,
  UpdateUserInput,
  UserListItem,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { hashPassword } from '../auth/password.js';
import { usersRepository } from './users.repository.js';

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

  async getUserById(userId: string): Promise<UserListItem> {
    const user = await usersRepository.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return user;
  },

  async createUser(
    input: CreateUserInput,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<UserListItem> {
    const duplicate = await usersRepository.emailExists(input.email);
    if (duplicate) {
      throw new ConflictError('A user with this email address already exists');
    }

    const validRoleCount = await usersRepository.countValidRoles(input.roleIds);
    if (validRoleCount !== input.roleIds.length) {
      throw new BadRequestError('One or more selected roles are invalid or inactive');
    }

    const passwordHash = await hashPassword(input.password);
    const createdId = await usersRepository.createUserWithRoles({
      email: input.email,
      fullName: input.fullName,
      phone: input.phone ? input.phone : null,
      passwordHash,
      status: input.status,
      mustChangePassword: input.mustChangePassword,
      roleIds: input.roleIds,
      actorUserId: meta.actorUserId,
    });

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
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<UserListItem> {
    const existing = await this.getUserById(userId);

    if (userId === meta.actorUserId && input.status && input.status !== 'active') {
      throw new BadRequestError('You cannot deactivate or lock your own active account');
    }

    if (input.roleIds) {
      const validRoleCount = await usersRepository.countValidRoles(input.roleIds);
      if (validRoleCount !== input.roleIds.length) {
        throw new BadRequestError('One or more selected roles are invalid or inactive');
      }
    }

    const revokeSessions = input.status !== undefined && input.status !== 'active';

    await usersRepository.updateUserWithRoles(userId, {
      ...input,
      actorUserId: meta.actorUserId,
      revokeSessions,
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

  async archiveUser(
    userId: string,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<void> {
    if (userId === meta.actorUserId) {
      throw new BadRequestError('You cannot archive your own active account');
    }

    const existing = await this.getUserById(userId);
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

  async resetUserPassword(
    userId: string,
    input: AdminResetPasswordInput,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<void> {
    await this.getUserById(userId);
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
};
