import type {
  CreateRoleInput,
  PermissionItem,
  RoleListItem,
  UpdateRoleInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { rolesRepository } from './roles.repository.js';

export const rolesService = {
  async listRoles(): Promise<RoleListItem[]> {
    return rolesRepository.listRoles();
  },

  async listPermissions(): Promise<PermissionItem[]> {
    return rolesRepository.listPermissions();
  },

  async createRole(
    input: CreateRoleInput,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<RoleListItem> {
    const exists = await rolesRepository.codeExists(input.code);
    if (exists) {
      throw new ConflictError('A role with this code already exists');
    }

    const validPermCount = await rolesRepository.countValidPermissions(input.permissionIds);
    if (validPermCount !== input.permissionIds.length) {
      throw new BadRequestError('One or more permissions are invalid');
    }

    const roleId = await rolesRepository.createRole({
      code: input.code,
      name: input.name,
      description: input.description ? input.description : null,
      permissionIds: input.permissionIds,
      actorUserId: meta.actorUserId,
    });

    const created = await rolesRepository.findRoleById(roleId);
    if (!created) {
      throw new NotFoundError('Role not found after creation');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'roles.create',
      entityType: 'role',
      entityId: roleId,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return created;
  },

  async updateRole(
    roleId: string,
    input: UpdateRoleInput,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<RoleListItem> {
    const existing = await rolesRepository.findRoleById(roleId);
    if (!existing) {
      throw new NotFoundError('Role not found');
    }

    if (existing.code === 'ceo_super_admin' && input.isActive === false) {
      throw new BadRequestError('CEO / Super Admin system role cannot be deactivated');
    }

    if (input.permissionIds) {
      const validPermCount = await rolesRepository.countValidPermissions(input.permissionIds);
      if (validPermCount !== input.permissionIds.length) {
        throw new BadRequestError('One or more permissions are invalid');
      }
    }

    await rolesRepository.updateRole(roleId, {
      ...input,
      actorUserId: meta.actorUserId,
    });

    const updated = await rolesRepository.findRoleById(roleId);
    if (!updated) {
      throw new NotFoundError('Role not found after update');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'roles.update',
      entityType: 'role',
      entityId: roleId,
      beforeData: existing,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return updated;
  },
};
