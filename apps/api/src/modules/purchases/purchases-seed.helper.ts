import { eq, sql } from 'drizzle-orm';
import type { PurchaseSettingsItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { systemSettings } from '../../db/schema/index.js';
import type { DbTx } from '../inventory/inventory.repository.js';

const PURCHASE_SETTINGS_KEY = 'purchase.settings';

export const DEFAULT_PURCHASE_SETTINGS: PurchaseSettingsItem = {
  prPrefix: 'PR',
  rfqPrefix: 'RFQ',
  poPrefix: 'PO',
  returnPrefix: 'PRET',
  financialYear: '2026-27',
  defaultPaymentTerms: '30 Days Net',
  defaultDeliveryTerms: 'Door Delivery at Warehouse / Site',
  defaultGstRatePercent: 18,
  defaultWarehouseId: null,
  allowSelfApproval: false,
  autoCreateApprovalOnPrSubmit: true,
  autoCreateApprovalOnPoCreate: true,
  emergencyAutoEscalateRole: 'ceo_super_admin',
  budgetWarningPercent: 75,
  budgetCriticalPercent: 90,
  enforceBudgetLimit: true,
  sendEmailOnRfq: true,
  sendEmailOnPoApproval: true,
  poEmailTemplateSubject: 'Purchase Order {{poNumber}} — Revotek Elevators',
  rfqEmailTemplateSubject: 'Request for Quotation {{rfqNumber}} — Revotek Elevators',
};

export async function getPurchaseSettings(): Promise<PurchaseSettingsItem> {
  const db = getDb();
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, PURCHASE_SETTINGS_KEY))
    .limit(1);

  if (!row || !row.value || typeof row.value !== 'object') {
    return DEFAULT_PURCHASE_SETTINGS;
  }
  return {
    ...DEFAULT_PURCHASE_SETTINGS,
    ...(row.value as Partial<PurchaseSettingsItem>),
  };
}

export async function savePurchaseSettings(
  input: PurchaseSettingsItem,
  actorUserId: string,
): Promise<PurchaseSettingsItem> {
  const db = getDb();
  const [existing] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, PURCHASE_SETTINGS_KEY))
    .limit(1);

  if (existing) {
    await db
      .update(systemSettings)
      .set({ value: input, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(systemSettings.id, existing.id));
  } else {
    await db.insert(systemSettings).values({
      key: PURCHASE_SETTINGS_KEY,
      value: input,
      description: 'Purchase prefixes, approval policies, budget thresholds, and email settings',
      isPublic: false,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    });
  }
  return input;
}

/**
 * Generates concurrency-safe document codes using PostgreSQL transaction-scoped advisory locks
 * and scanning existing numeric suffixes so soft-deleted or parallel rows never collide.
 */
export async function generateNextPurchaseDocNumber(
  tx: DbTx,
  lockKey: number,
  tableName: string,
  columnName: string,
  prefix: string,
  padWidth = 4,
): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${lockKey})`);
  const res = await tx.execute(
    sql.raw(
      `SELECT COALESCE(MAX(NULLIF(regexp_replace(${columnName}, '^.*-', ''), '')::int), 0) AS max_seq FROM ${tableName} WHERE ${columnName} LIKE '${prefix}-%'`,
    ),
  );
  const rows = (res as { rows?: Array<{ max_seq?: number | string }> }).rows ?? [];
  const nextSeq = Number(rows[0]?.max_seq ?? 0) + 1;
  return `${prefix}-${String(nextSeq).padStart(padWidth, '0')}`;
}
