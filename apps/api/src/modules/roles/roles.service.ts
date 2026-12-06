import type { CreateRoleInput, UpdateRoleInput } from '@revotek/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { rolesRepository } from './roles.repository.js';

export interface RoleActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  actorRoleCodes?: string[];
  actorPermissions?: string[];
}

export const rolesService = {
  listRoles() {
    return rolesRepository.listRoles();
  },

  listPermissions() {
    return rolesRepository.listPermissions();
  },

  async createRole(input: CreateRoleInput, meta: RoleActorMeta) {
    if (await rolesRepository.codeExists(input.code)) {
      throw new ConflictError('A role with this code already exists');
    }

    const isSuperAdmin = meta.actorRoleCodes?.includes('ceo_super_admin') ?? true;
    if (!isSuperAdmin && input.hierarchyLevel !== undefined && input.hierarchyLevel >= 90) {
      throw new ForbiddenError('Only CEO / Super Admin can assign privileged role hierarchy levels');
    }

    if (input.permissionIds.length > 0) {
      const validPermCount = await rolesRepository.countValidPermissions(input.permissionIds);
      if (validPermCount !== input.permissionIds.length) {
        throw new BadRequestError('One or more permissions are invalid');
      }

      if (!isSuperAdmin && meta.actorPermissions) {
        const requestedMeta = await rolesRepository.getPermissionMetadataByIds(input.permissionIds);
        const callerSet = new Set(meta.actorPermissions);
        for (const perm of requestedMeta) {
          if (perm.isSensitive || !callerSet.has(perm.code)) {
            throw new ForbiddenError(
              `You cannot grant permission "${perm.code}" without holding it or Super Admin clearance`,
            );
          }
        }
      }
    }

    const roleId = await rolesRepository.createRole({
      code: input.code,
      name: input.name,
      description: input.description?.trim() ? input.description.trim() : null,
      hierarchyLevel: input.hierarchyLevel ?? 10,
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

  async updateRole(roleId: string, input: UpdateRoleInput, meta: RoleActorMeta) {
    const existing = await rolesRepository.findRoleById(roleId);
    if (!existing) {
      throw new NotFoundError('Role not found');
    }

    if (existing.code === 'ceo_super_admin') {
      throw new BadRequestError('CEO / Super Admin system role cannot be modified or deactivated');
    }

    const isSuperAdmin = meta.actorRoleCodes?.includes('ceo_super_admin') ?? true;
    if (!isSuperAdmin && input.hierarchyLevel !== undefined && input.hierarchyLevel >= 90) {
      throw new ForbiddenError('Only CEO / Super Admin can assign privileged role hierarchy levels');
    }

    if (input.permissionIds) {
      const validPermCount = await rolesRepository.countValidPermissions(input.permissionIds);
      if (validPermCount !== input.permissionIds.length) {
        throw new BadRequestError('One or more permissions are invalid');
      }

      if (!isSuperAdmin && meta.actorPermissions) {
        const requestedMeta = await rolesRepository.getPermissionMetadataByIds(input.permissionIds);
        const existingSet = new Set(existing.permissionIds);
        const callerSet = new Set(meta.actorPermissions);
        for (const perm of requestedMeta) {
          const isNewGrant = !existingSet.has(perm.id);
          if (isNewGrant && (perm.isSensitive || !callerSet.has(perm.code))) {
            throw new ForbiddenError(
              `You cannot grant permission "${perm.code}" without holding it or Super Admin clearance`,
            );
          }
        }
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

  async getRoleDetail(roleId: string) {
    const detail = await rolesRepository.getRoleDetail(roleId);
    if (!detail) {
      throw new NotFoundError('Role not found');
    }
    return detail;
  },

  async duplicateRole(
    roleId: string,
    input: { code: string; name: string; description?: string },
    meta: RoleActorMeta,
  ) {
    const source = await rolesRepository.findRoleById(roleId);
    if (!source) {
      throw new NotFoundError('Source role not found');
    }
    if (await rolesRepository.codeExists(input.code)) {
      throw new ConflictError('A role with this code already exists');
    }

    const isSuperAdmin = meta.actorRoleCodes?.includes('ceo_super_admin') ?? true;
    let permIds = [...source.permissionIds];
    if (!isSuperAdmin && meta.actorPermissions) {
      const callerSet = new Set(meta.actorPermissions);
      const sourceMeta = await rolesRepository.getPermissionMetadataByIds(permIds);
      permIds = sourceMeta
        .filter((p) => !p.isSensitive && callerSet.has(p.code))
        .map((p) => p.id);
    }

    const newId = await rolesRepository.createRole({
      code: input.code,
      name: input.name,
      description: input.description?.trim() || source.description,
      hierarchyLevel: Math.min(source.hierarchyLevel ?? 10, 50),
      permissionIds: permIds,
      actorUserId: meta.actorUserId,
    });

    const created = await rolesRepository.findRoleById(newId);
    if (!created) {
      throw new NotFoundError('Duplicated role not found');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'roles.duplicate',
      entityType: 'role',
      entityId: newId,
      afterData: { sourceRoleId: roleId, code: input.code, permissionCount: permIds.length },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return created;
  },

  async deleteRole(roleId: string, meta: RoleActorMeta): Promise<void> {
    const existing = await rolesRepository.findRoleById(roleId);
    if (!existing) {
      throw new NotFoundError('Role not found');
    }
    if (existing.isSystem) {
      throw new BadRequestError('Built-in system roles cannot be deleted');
    }
    if (existing.userCount > 0) {
      throw new BadRequestError(
        `Cannot delete role "${existing.name}" because ${existing.userCount} user(s) are currently assigned`,
      );
    }

    await rolesRepository.softDeleteRole(roleId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'roles.delete',
      entityType: 'role',
      entityId: roleId,
      beforeData: existing,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
