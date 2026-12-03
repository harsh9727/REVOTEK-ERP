import { eq } from 'drizzle-orm';
import type { AmcSettingsItem } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { amcPackages, systemSettings } from '../../db/schema/index.js';

export const DEFAULT_AMC_SETTINGS: AmcSettingsItem = {
  defaultTaxRatePercent: 18,
  defaultResponseSlaHours: 4,
  defaultResolutionSlaHours: 24,
  defaultGraceDaysAfterExpiry: 7,
  reminderLeadDays: [60, 30, 15, 7, 1],
  autoGenerateVisitsOnActivation: true,
  autoDispatchTaskDaysBefore: 7,
  skipSundaysOnSchedule: true,
  skipCompanyHolidaysOnSchedule: true,
  requireApprovalForDiscountPercentAbove: 15,
  defaultScheduleMode: 'per_elevator',
  defaultTermsAndConditions:
    '1. Preventive maintenance shall be performed during working hours.\n2. Customer shall provide uninterrupted hoistway & machine room access.\n3. Spare replacements are governed by the selected AMC plan tier.',
};

const AMC_SETTINGS_KEY = 'amc.settings';

const DEFAULT_PACKAGES = [
  {
    code: 'COMP-STD',
    name: 'Comprehensive Gold AMC',
    planType: 'comprehensive' as const,
    defaultBillingFrequency: 'quarterly' as const,
    defaultVisitFrequency: 'monthly' as const,
    defaultDurationMonths: 12,
    defaultPricePerElevator: '36000.00',
    defaultTaxRatePercent: '18.00',
    sparePartsIncluded: true,
    emergencyCalloutIncluded: true,
    includedCalloutsCount: 0,
    responseSlaHours: 2,
    resolutionSlaHours: 12,
    scopeSummary: 'Full preventive maintenance, breakdown callouts, and covered spare parts replacement.',
    exclusionsSummary: 'Vandalism, water flooding, power surge damage, and cabin interiors/glass.',
    defaultChecklistItems: [
      { title: 'Machine room & drive controller inspection', required: true, requiresPhoto: false },
      { title: 'Hoist rope / belt tension and wear check', required: true, requiresPhoto: true },
      { title: 'Door interlock, safety edge & ARD test', required: true, requiresPhoto: false },
      { title: 'Cabin ride comfort, levelling & intercom test', required: true, requiresPhoto: false },
    ],
  },
  {
    code: 'SEMI-STD',
    name: 'Semi-Comprehensive Silver AMC',
    planType: 'semi_comprehensive' as const,
    defaultBillingFrequency: 'quarterly' as const,
    defaultVisitFrequency: 'monthly' as const,
    defaultDurationMonths: 12,
    defaultPricePerElevator: '24000.00',
    defaultTaxRatePercent: '18.00',
    sparePartsIncluded: true,
    emergencyCalloutIncluded: true,
    includedCalloutsCount: 12,
    responseSlaHours: 4,
    resolutionSlaHours: 24,
    scopeSummary: 'Scheduled PM, consumables, relays, switches, and wear-and-tear minor spares.',
    exclusionsSummary: 'Major assemblies: traction motor, VVVF drive, main ropes, PCB boards.',
    defaultChecklistItems: [
      { title: 'Lubrication of guide rails & door tracks', required: true, requiresPhoto: false },
      { title: 'Safety brake & overspeed governor inspection', required: true, requiresPhoto: false },
      { title: 'Pit cleanliness & limit switch verification', required: true, requiresPhoto: true },
    ],
  },
  {
    code: 'NONCOMP-STD',
    name: 'Non-Comprehensive Labour AMC',
    planType: 'non_comprehensive' as const,
    defaultBillingFrequency: 'half_yearly' as const,
    defaultVisitFrequency: 'monthly' as const,
    defaultDurationMonths: 12,
    defaultPricePerElevator: '15000.00',
    defaultTaxRatePercent: '18.00',
    sparePartsIncluded: false,
    emergencyCalloutIncluded: true,
    includedCalloutsCount: 6,
    responseSlaHours: 6,
    resolutionSlaHours: 48,
    scopeSummary: 'Preventive inspection, cleaning, lubrication, and breakdown labour; all spares chargeable.',
    exclusionsSummary: 'All spare parts, cables, batteries, drives, and major repairs.',
    defaultChecklistItems: [
      { title: 'General cleaning, oiling & electrical terminal tightness', required: true, requiresPhoto: false },
      { title: 'Safety gear & landing door operation check', required: true, requiresPhoto: false },
    ],
  },
];

let seededDefaults = false;

export async function ensureAmcDefaults(actorUserId?: string): Promise<void> {
  if (seededDefaults) return;
  const db = getDb();

  const [existingSetting] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, AMC_SETTINGS_KEY))
    .limit(1);

  if (!existingSetting) {
    await db
      .insert(systemSettings)
      .values({
        key: AMC_SETTINGS_KEY,
        value: DEFAULT_AMC_SETTINGS,
        description: 'AMC module SLA, scheduling, discount approval, and reminder settings',
        isPublic: false,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  for (const pkg of DEFAULT_PACKAGES) {
    await db
      .insert(amcPackages)
      .values({
        ...pkg,
        termsAndConditions: DEFAULT_AMC_SETTINGS.defaultTermsAndConditions,
        createdBy: actorUserId ?? null,
        updatedBy: actorUserId ?? null,
      })
      .onConflictDoNothing();
  }

  seededDefaults = true;
}

export async function getAmcSettings(): Promise<AmcSettingsItem> {
  await ensureAmcDefaults();
  const db = getDb();
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, AMC_SETTINGS_KEY))
    .limit(1);

  if (!row || typeof row.value !== 'object' || row.value === null) {
    return DEFAULT_AMC_SETTINGS;
  }
  return {
    ...DEFAULT_AMC_SETTINGS,
    ...(row.value as Partial<AmcSettingsItem>),
  };
}

export async function saveAmcSettings(
  input: AmcSettingsItem,
  actorUserId: string,
): Promise<AmcSettingsItem> {
  const db = getDb();
  const merged = { ...DEFAULT_AMC_SETTINGS, ...input };
  const [existing] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, AMC_SETTINGS_KEY))
    .limit(1);

  if (existing) {
    await db
      .update(systemSettings)
      .set({ value: merged, updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(systemSettings.id, existing.id));
  } else {
    await db.insert(systemSettings).values({
      key: AMC_SETTINGS_KEY,
      value: merged,
      description: 'AMC module SLA, scheduling, discount approval, and reminder settings',
      isPublic: false,
      createdBy: actorUserId,
      updatedBy: actorUserId,
    });
  }
  seededDefaults = true;
  return merged;
}
