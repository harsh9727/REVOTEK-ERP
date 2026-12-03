import { eq } from 'drizzle-orm';
import {
  DMS_DEFAULT_CATEGORIES,
  dmsSettingsSchema,
  type DmsSettingsInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { dmsCategories, dmsFolders, systemSettings } from '../../db/schema/index.js';

const DMS_SETTINGS_KEY = 'document_settings';

let seedPromise: Promise<void> | null = null;

export async function ensureDmsDefaultsSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const db = getDb();
    const existingCats = await db.select({ code: dmsCategories.code, id: dmsCategories.id }).from(dmsCategories);
    const catByCode = new Map(existingCats.map((c) => [c.code, c.id]));

    let sortOrder = 10;
    for (const def of DMS_DEFAULT_CATEGORIES) {
      if (!catByCode.has(def.code)) {
        const [inserted] = await db
          .insert(dmsCategories)
          .values({
            code: def.code,
            name: def.name,
            icon: def.icon,
            approvalRequired: def.approvalRequired,
            approvalLevels: 1,
            expiryTrackingEnabled: def.expiryTracking,
            reminderDays: [30, 15, 7, 1, 0],
            retentionDays: def.retentionDays,
            defaultPermissionRoles: [],
            isActive: true,
            sortOrder,
          })
          .onConflictDoNothing()
          .returning({ id: dmsCategories.id, code: dmsCategories.code });
        if (inserted) catByCode.set(inserted.code, inserted.id);
      }
      sortOrder += 10;
    }

    const existingFolders = await db.select({ slug: dmsFolders.slug }).from(dmsFolders);
    const existingSlugs = new Set(existingFolders.map((f) => f.slug));

    const defaultFolders: Array<{ name: string; slug: string; catCode: string; moduleScope: string }> = [
      { name: 'HR', slug: 'hr', catCode: 'HR', moduleScope: 'hr' },
      { name: 'Employees', slug: 'employees', catCode: 'EMP', moduleScope: 'employee' },
      { name: 'Customers', slug: 'customers', catCode: 'CUST', moduleScope: 'customer' },
      { name: 'Sites', slug: 'sites', catCode: 'SITE', moduleScope: 'site' },
      { name: 'Elevators', slug: 'elevators', catCode: 'ELV', moduleScope: 'elevator' },
      { name: 'AMC Contracts', slug: 'amc-contracts', catCode: 'AMC', moduleScope: 'amc' },
      { name: 'Finance', slug: 'finance', catCode: 'FIN', moduleScope: 'finance' },
      { name: 'Purchase', slug: 'purchase', catCode: 'PUR', moduleScope: 'purchase' },
      { name: 'Company Legal', slug: 'company-legal', catCode: 'LEGAL', moduleScope: 'legal' },
      { name: 'Other', slug: 'other', catCode: 'OTHER', moduleScope: 'other' },
    ];

    for (const folder of defaultFolders) {
      if (!existingSlugs.has(folder.slug)) {
        await db
          .insert(dmsFolders)
          .values({
            name: folder.name,
            slug: folder.slug,
            categoryId: catByCode.get(folder.catCode) ?? null,
            moduleScope: folder.moduleScope as 'hr' | 'employee' | 'customer' | 'site' | 'elevator' | 'amc' | 'finance' | 'purchase' | 'legal' | 'other',
            isSystem: true,
          })
          .onConflictDoNothing();
      }
    }
  })();

  try {
    await seedPromise;
  } finally {
    seedPromise = null;
  }
}

export async function getDmsSettingsRecord(): Promise<DmsSettingsInput> {
  const db = getDb();
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, DMS_SETTINGS_KEY))
    .limit(1);
  return dmsSettingsSchema.parse(row?.value ?? {});
}

export async function upsertDmsSettingsRecord(
  input: DmsSettingsInput,
  actorUserId: string,
): Promise<DmsSettingsInput> {
  const db = getDb();
  const parsed = dmsSettingsSchema.parse(input);
  await db
    .insert(systemSettings)
    .values({
      key: DMS_SETTINGS_KEY,
      value: parsed as unknown as Record<string, unknown>,
      description: 'Enterprise Document Management configuration and retention defaults',
      isPublic: false,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: {
        value: parsed as unknown as Record<string, unknown>,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      },
    });
  return parsed;
}
