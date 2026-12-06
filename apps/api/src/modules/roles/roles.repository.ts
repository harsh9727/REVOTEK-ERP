import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PermissionItem, RoleDetailResponse, RoleListItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  departments,
  employees,
  permissions,
  rolePermissions,
  roles,
  userRoles,
  users,
} from '../../db/schema/index.js';

export const rolesRepository = {
  async listRoles(): Promise<RoleListItem[]> {
    const db = getDb();
    const roleRows = await db
      .select()
      .from(roles)
      .where(isNull(roles.deletedAt))
      .orderBy(desc(roles.hierarchyLevel), asc(roles.name));
    if (roleRows.length === 0) return [];

    const rolePermRows = await db.select().from(rolePermissions);
    const userCountRows = await db
      .select({
        roleId: userRoles.roleId,
        count: sql<number>`count(*)::int`,
      })
      .from(userRoles)
      .innerJoin(users, eq(userRoles.userId, users.id))
      .where(isNull(users.deletedAt))
      .groupBy(userRoles.roleId);

    const permsByRole = new Map<string, string[]>();
    for (const rp of rolePermRows) {
      const list = permsByRole.get(rp.roleId) ?? [];
      list.push(rp.permissionId);
      permsByRole.set(rp.roleId, list);
    }

    const countByRole = new Map(userCountRows.map((c) => [c.roleId, c.count]));

    return roleRows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      isActive: r.isActive,
      hierarchyLevel: r.hierarchyLevel,
      permissionIds: permsByRole.get(r.id) ?? [],
      userCount: countByRole.get(r.id) ?? 0,
    }));
  },

  async listPermissions(): Promise<PermissionItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: permissions.id,
        code: permissions.code,
        module: permissions.module,
        action: permissions.action,
        category: permissions.category,
        isSensitive: permissions.isSensitive,
        description: permissions.description,
      })
      .from(permissions)
      .orderBy(asc(permissions.module), asc(permissions.action));
    return rows;
  },

  async findRoleById(roleId: string): Promise<RoleListItem | null> {
    const all = await this.listRoles();
    return all.find((r) => r.id === roleId) ?? null;
  },

  async getRoleDetail(roleId: string): Promise<RoleDetailResponse | null> {
    const role = await this.findRoleById(roleId);
    if (!role) return null;

    const db = getDb();
    const assignedUsers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        status: users.status,
        departmentName: departments.name,
      })
      .from(userRoles)
      .innerJoin(users, eq(userRoles.userId, users.id))
      .leftJoin(employees, and(eq(employees.userId, users.id), isNull(employees.deletedAt)))
      .leftJoin(departments, eq(employees.departmentId, departments.id))
      .where(and(eq(userRoles.roleId, roleId), isNull(users.deletedAt)))
      .orderBy(asc(users.fullName));

    return {
      role,
      assignedUsers,
    };
  },

  async getPermissionMetadataByIds(
    permissionIds: string[],
  ): Promise<Array<{ id: string; code: string; isSensitive: boolean }>> {
    if (permissionIds.length === 0) return [];
    const db = getDb();
    return db
      .select({
        id: permissions.id,
        code: permissions.code,
        isSensitive: permissions.isSensitive,
      })
      .from(permissions)
      .where(inArray(permissions.id, permissionIds));
  },

  async codeExists(code: string): Promise<boolean> {
    const db = getDb();
    const [existing] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(eq(roles.code, code))
      .limit(1);
    return Boolean(existing);
  },

  async countValidPermissions(permissionIds: string[]): Promise<number> {
    if (permissionIds.length === 0) return 0;
    const db = getDb();
    const rows = await db
      .select({ id: permissions.id })
      .from(permissions)
      .where(inArray(permissions.id, permissionIds));
    return rows.length;
  },

  async createRole(input: {
    code: string;
    name: string;
    description: string | null;
    hierarchyLevel?: number;
    permissionIds: string[];
    actorUserId: string;
  }): Promise<string> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(roles)
        .values({
          code: input.code,
          name: input.name,
          description: input.description,
          hierarchyLevel: input.hierarchyLevel ?? 10,
          isSystem: false,
          isActive: true,
          createdBy: input.actorUserId,
          updatedBy: input.actorUserId,
        })
        .returning({ id: roles.id });

      if (!created) {
        throw new Error('Failed to create role');
      }

      if (input.permissionIds.length > 0) {
        await tx.insert(rolePermissions).values(
          input.permissionIds.map((permissionId) => ({
            roleId: created.id,
            permissionId,
          })),
        );
      }

      return created.id;
    });
  },

  async updateRole(
    roleId: string,
    input: {
      name?: string;
      description?: string | null;
      isActive?: boolean;
      hierarchyLevel?: number;
      permissionIds?: string[];
      actorUserId: string;
    },
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      await tx
        .update(roles)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.hierarchyLevel !== undefined ? { hierarchyLevel: input.hierarchyLevel } : {}),
          updatedBy: input.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(roles.id, roleId));

      if (input.permissionIds) {
        await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
        if (input.permissionIds.length > 0) {
          await tx.insert(rolePermissions).values(
            input.permissionIds.map((permissionId) => ({
              roleId,
              permissionId,
            })),
          );
        }
      }
    });
  },

  async softDeleteRole(roleId: string, actorUserId: string): Promise<void> {
    const db = getDb();
    await db
      .update(roles)
      .set({
        deletedAt: new Date(),
        isActive: false,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(roles.id, roleId));
  },
};
