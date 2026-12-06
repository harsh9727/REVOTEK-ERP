import { desc, eq } from 'drizzle-orm';
import {
  updateReportSettingsSchema,
  type RecordExportCompanyMeta,
  type ReportSettingsConfig,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { mediaAssets, systemSettings } from '../../db/schema/index.js';
import { fetchImageBufferSafely } from '../../shared/media/remote-image.js';
import { adminRepository } from '../admin/admin.repository.js';

export interface ReportBrandingContext {
  company: RecordExportCompanyMeta;
  companyLogoUrl: string | null;
  logoBuffer: Buffer | null;
  settings: ReportSettingsConfig;
}

export async function getReportSettingsOnly(): Promise<ReportSettingsConfig> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'report_settings'))
    .limit(1);
  return updateReportSettingsSchema.parse((row?.value as Record<string, unknown>) ?? {});
}

export async function getReportBrandingContext(): Promise<ReportBrandingContext> {
  const db = getDb();
  const [settings, companySettings, logoAssets] = await Promise.all([
    getReportSettingsOnly(),
    adminRepository.getCompanySettings(),
    db
      .select({ secureUrl: mediaAssets.secureUrl })
      .from(mediaAssets)
      .where(eq(mediaAssets.category, 'company_logo'))
      .orderBy(desc(mediaAssets.createdAt))
      .limit(1),
  ]);

  const logoUrl = logoAssets[0]?.secureUrl ?? null;
  const logoBuffer = settings.includeCompanyLogo ? await fetchImageBufferSafely(logoUrl) : null;

  return {
    company: {
      name: companySettings.companyName || 'Revotek Elevators',
      legalName: companySettings.legalName ?? null,
      email: companySettings.email ?? null,
      phone: companySettings.phone ?? null,
      address: companySettings.address ?? null,
      gstin: companySettings.gstin ?? null,
    },
    companyLogoUrl: logoUrl,
    logoBuffer,
    settings,
  };
}
