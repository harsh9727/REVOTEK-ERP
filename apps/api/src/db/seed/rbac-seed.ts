import { eq } from 'drizzle-orm';
import { getEnv } from '../../config/env.js';
import { hashPassword } from '../../modules/auth/password.js';
import { syncSystemReportCatalog } from '../../modules/reports/report-library.repository.js';
import { syncGuidanceKnowledgeCatalog } from '../../modules/guidance/guidance-seed.helper.js';
import { getLogger } from '../../shared/logger/logger.js';
import { closeDatabase, getDb } from '../index.js';
import { permissions, rolePermissions, roles, userRoles, users } from '../schema/index.js';
import { INITIAL_ROLES, PERMISSION_CATALOG } from './rbac-catalog.js';

const SENSITIVE_MODULES = new Set([
  'payroll',
  'payslips',
  'finance',
  'expenses',
  'payments',
  'audit_logs',
  'administration',
  'roles',
  'settings',
]);

function inferHierarchyLevel(code: string): number {
  if (code === 'ceo_super_admin') return 100;
  if (code === 'system_admin') return 90;
  if (code.endsWith('_manager')) return 60;
  if (code === 'accountant' || code.endsWith('_executive') || code.endsWith('_coordinator')) return 35;
  if (code === 'technician' || code === 'customer_care' || code === 'employee') return 20;
  return 10;
}

export async function seedRbacAndAdmin(): Promise<void> {
  const env = getEnv();
  const logger = getLogger();
  const db = getDb();

  logger.info('Seeding Revotek ERP permissions catalog...');
  for (const perm of PERMISSION_CATALOG) {
    const isSensitive =
      SENSITIVE_MODULES.has(perm.module) ||
      perm.code.includes('verify') ||
      perm.code.includes('delete') ||
      perm.code.includes('approve');

    await db
      .insert(permissions)
      .values({
        ...perm,
        category: perm.module,
        isSensitive,
      })
      .onConflictDoUpdate({
        target: permissions.code,
        set: {
          module: perm.module,
          action: perm.action,
          category: perm.module,
          isSensitive,
          description: perm.description,
        },
      });
  }

  const allPermissions = await db.select().from(permissions);
  const permissionIdByCode = new Map(allPermissions.map((p) => [p.code, p.id]));

  logger.info('Seeding Revotek ERP roles...');
  for (const roleDef of INITIAL_ROLES) {
    const hierarchyLevel = inferHierarchyLevel(roleDef.code);
    const [roleRow] = await db
      .insert(roles)
      .values({
        code: roleDef.code,
        name: roleDef.name,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
        hierarchyLevel,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: roles.code,
        set: {
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
          hierarchyLevel,
        },
      })
      .returning();

    if (!roleRow) continue;

    const targetCodes =
      roleDef.permissionCodes[0] === '*'
        ? allPermissions.map((p) => p.code)
        : roleDef.permissionCodes;

    for (const code of targetCodes) {
      const permissionId = permissionIdByCode.get(code);
      if (!permissionId) continue;
      await db
        .insert(rolePermissions)
        .values({
          roleId: roleRow.id,
          permissionId,
        })
        .onConflictDoNothing();
    }
  }

  if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
    const email = env.SEED_ADMIN_EMAIL.toLowerCase();
    const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    let adminUserId = existingUser?.id;
    if (!adminUserId) {
      const passwordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);
      const [created] = await db
        .insert(users)
        .values({
          email,
          fullName: env.SEED_ADMIN_NAME,
          passwordHash,
          status: 'active',
          mustChangePassword: false,
        })
        .returning();
      adminUserId = created?.id;
      logger.info({ email }, 'Bootstrap CEO / Super Admin account created');
    }

    const [ceoRole] = await db
      .select()
      .from(roles)
      .where(eq(roles.code, 'ceo_super_admin'))
      .limit(1);

    if (adminUserId && ceoRole) {
      await db
        .insert(userRoles)
        .values({
          userId: adminUserId,
          roleId: ceoRole.id,
        })
        .onConflictDoNothing();
    }
  } else {
    logger.info('SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set; skipped bootstrap admin user.');
  }

  logger.info('Syncing centralized ERP Report Library catalog...');
  await syncSystemReportCatalog(true);

  logger.info('Syncing centralized Guidance & Knowledge Center catalog...');
  await syncGuidanceKnowledgeCatalog(true);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('rbac-seed.ts')) {
  seedRbacAndAdmin()
    .then(async () => {
      await closeDatabase();
      process.exit(0);
    })
    .catch(async (err) => {
      getLogger().error({ err }, 'RBAC seed failed');
      await closeDatabase();
      process.exit(1);
    });
}
