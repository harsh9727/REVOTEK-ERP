import type { ReportSettingsConfig, ReportSettingsResponse } from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { systemSettings } from '../../db/schema/index.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { getReportBrandingContext } from './report-branding.helper.js';

export const reportSettingsService = {
  async getSettings(): Promise<ReportSettingsResponse> {
    const branding = await getReportBrandingContext();
    return {
      ...branding.settings,
      companyName: branding.company.name,
      companyLogoUrl: branding.companyLogoUrl,
      companyEmail: branding.company.email ?? null,
      companyPhone: branding.company.phone ?? null,
      companyAddress: branding.company.address ?? null,
      companyGstin: branding.company.gstin ?? null,
    };
  },

  async updateSettings(
    input: ReportSettingsConfig,
    auth: AuthContext,
    auditMeta: { ipAddress: string | null; requestId: string | null },
  ): Promise<ReportSettingsResponse> {
    const db = getDb();
    const before = await this.getSettings();

    await db
      .insert(systemSettings)
      .values({
        key: 'report_settings',
        value: input,
        description: 'Enterprise Report Management default formatting, retention, scheduling & sharing settings',
        isPublic: false,
        createdBy: auth.user.id,
        updatedBy: auth.user.id,
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: input,
          updatedBy: auth.user.id,
          updatedAt: new Date(),
        },
      });

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'reports.settings.update',
      entityType: 'system_setting',
      entityId: 'report_settings',
      beforeData: before,
      afterData: input,
      ipAddress: auditMeta.ipAddress,
      requestId: auditMeta.requestId,
    });

    return this.getSettings();
  },
};
