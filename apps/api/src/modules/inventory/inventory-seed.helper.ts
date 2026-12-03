import { eq } from 'drizzle-orm';
import {
  DEFAULT_ELEVATOR_INVENTORY_CATEGORIES,
  type InventorySettingsItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { itemCategories, systemSettings, units, warehouses } from '../../db/schema/index.js';

export const DEFAULT_INVENTORY_SETTINGS: InventorySettingsItem = {
  valuationMethod: 'weighted_average',
  allowNegativeStock: false,
  autoUpdateUnitCostOnGrn: true,
  requireGrnVerificationBeforeStockPost: true,
  requireIssueApprovalBeforeDispatch: true,
  requireAdjustmentApproval: true,
  defaultTaxRatePercent: 18,
  lowStockReminderCooldownHours: 24,
  reservationExpiryDaysDefault: 30,
};

const INVENTORY_SETTINGS_KEY = 'inventory.settings';

const DEFAULT_UNITS = [
  { code: 'NOS', name: 'Numbers / Pieces' },
  { code: 'PCS', name: 'Pieces' },
  { code: 'SET', name: 'Complete Set' },
  { code: 'MTR', name: 'Meters' },
  { code: 'KG', name: 'Kilograms' },
  { code: 'LTR', name: 'Liters' },
  { code: 'BOX', name: 'Box / Carton' },
];

let seededDefaults = false;

export async function ensureInventoryDefaults(actorUserId?: string): Promise<void> {
  if (seededDefaults) return;
  const db = getDb();

  const [existingSetting] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, INVENTORY_SETTINGS_KEY))
    .limit(1);

  if (!existingSetting) {
    await db
      .insert(systemSettings)
      .values({
        key: INVENTORY_SETTINGS_KEY,
        value: DEFAULT_INVENTORY_SETTINGS,
        description: 'Inventory costing, negative-stock policy, GRN verification, and alert settings',
        isPublic: false,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  for (let i = 0; i < DEFAULT_ELEVATOR_INVENTORY_CATEGORIES.length; i += 1) {
    const cat = DEFAULT_ELEVATOR_INVENTORY_CATEGORIES[i]!;
    await db
      .insert(itemCategories)
      .values({
        code: cat.code,
        name: cat.name,
        sortOrder: (i + 1) * 10,
        isActive: true,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  for (const unit of DEFAULT_UNITS) {
    await db
      .insert(units)
      .values({
        code: unit.code,
        name: unit.name,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  const existingWh = await db.select({ id: warehouses.id }).from(warehouses).limit(1);
  if (existingWh.length === 0) {
    await db
      .insert(warehouses)
      .values({
        code: 'WH-MAIN',
        name: 'Central Main Warehouse',
        warehouseType: 'main',
        location: 'Head Office & Central Store',
        isActive: true,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  seededDefaults = true;
}

export async function getInventorySettings(): Promise<InventorySettingsItem> {
  await ensureInventoryDefaults();
  const db = getDb();
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, INVENTORY_SETTINGS_KEY))
    .limit(1);

  if (!row || typeof row.value !== 'object' || row.value === null) {
    return DEFAULT_INVENTORY_SETTINGS;
  }
  return {
    ...DEFAULT_INVENTORY_SETTINGS,
    ...(row.value as Partial<InventorySettingsItem>),
  };
}

export async function saveInventorySettings(
  input: InventorySettingsItem,
  actorUserId: string,
): Promise<InventorySettingsItem> {
  const db = getDb();
  const merged = { ...DEFAULT_INVENTORY_SETTINGS, ...input };
  const [existing] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, INVENTORY_SETTINGS_KEY))
    .limit(1);

  if (existing) {
    await db
      .update(systemSettings)
      .set({ value: merged, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(systemSettings.id, existing.id));
  } else {
    await db.insert(systemSettings).values({
      key: INVENTORY_SETTINGS_KEY,
      value: merged,
      description: 'Inventory costing, negative-stock policy, GRN verification, and alert settings',
      isPublic: false,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    });
  }
  seededDefaults = true;
  return merged;
}
