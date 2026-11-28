import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { PermissionItem, RoleListItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { permissions, rolePermissions, roles, userRoles } from '../../db/schema/index.js';

export const rolesRepository = {
  async listRoles(): Promise<RoleListItem[]> {
    const db = getDb();
    const roleRows = await db.select().from(roles).orderBy(asc(roles.name));
    if (roleRows.length === 0) return [];

    const rolePermRows = await db.select().from(rolePermissions);
    const userCountRows = await db
      .select({
        roleId: userRoles.roleId,
        count: sql<number>`count(*)::int`,
      })
      .from(userRoles)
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
};
