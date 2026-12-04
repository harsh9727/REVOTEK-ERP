import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_REPORT_TYPES,
  notificationReportQuerySchema,
  registerNotificationDeviceSchema,
  updateNotificationSettingsSchema,
  upsertNotificationRuleSchema,
  upsertNotificationScheduleSchema,
  upsertNotificationTemplateSchema,
} from '@revotek/shared';
import { resetEnvCache } from '../config/env.js';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  dispatchEmailChannel,
  dispatchPushRelayChannel,
  dispatchSmsChannel,
  dispatchWhatsAppChannel,
  getProviderReadiness,
} from '../modules/notifications/notification-providers.js';
import { isWithinQuietHours } from '../modules/notifications/notification-recipient.resolver.js';
import { notificationStreamHub } from '../modules/notifications/notification-stream.hub.js';
import {
  extractTemplateVariables,
  renderSafeEmailHtmlFromText,
  renderSafeTemplateText,
} from '../modules/notifications/notification-template.service.js';

describe('Notifications Phases 2–9 — Enterprise Features, Providers, Templates & Security', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      SMTP_HOST: '',
      WHATSAPP_API_URL: '',
      WHATSAPP_ACCESS_TOKEN: '',
      WHATSAPP_PHONE_NUMBER_ID: '',
      TWILIO_ACCOUNT_SID: '',
      TWILIO_AUTH_TOKEN: '',
      SMS_PROVIDER_URL: '',
      VAPID_PUBLIC_KEY: '',
      VAPID_PRIVATE_KEY: '',
      MOBILE_PUSH_WEBHOOK_URL: '',
    };
    resetEnvCache();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
  });

  it('renders multilingual templates safely with XSS HTML escaping', () => {
    const body = 'Hello {{employee_name}}, task {{task_title}} due on {{due_date}}.';
    expect(extractTemplateVariables(body)).toEqual(['employee_name', 'task_title', 'due_date']);

    const safeHtml = renderSafeEmailHtmlFromText(
      'New Task: <script>alert(1)</script>',
      renderSafeTemplateText(body, {
        employee_name: '<img src=x onerror=alert(1)>',
        task_title: 'Lift Check',
        due_date: '2026-12-10',
      }),
    );
    expect(safeHtml).not.toContain('<script>');
    expect(safeHtml).not.toContain('<img ');
    expect(safeHtml).toContain('&lt;script&gt;');

    const guBody = renderSafeTemplateText('નમસ્તે {{employee_name}}, કાર્ય: {{task_title}}', {
      employee_name: 'અમિત શાહ',
      task_title: 'AMC વિઝિટ',
    });
    expect(guBody).toContain('અમિત શાહ');
    expect(guBody).toContain('AMC વિઝિટ');
  });

  it('never simulates delivery when external provider credentials are missing', async () => {
    const readiness = getProviderReadiness();
    expect(readiness.smtpConfigured).toBe(false);
    expect(readiness.whatsappConfigured).toBe(false);
    expect(readiness.smsConfigured).toBe(false);
    expect(readiness.browserPushConfigured).toBe(false);
    expect(readiness.mobilePushConfigured).toBe(false);

    const emailOut = await dispatchEmailChannel({
      toEmail: 'user@revotek.in',
      subject: 'Test',
      text: 'Test',
      html: '<p>Test</p>',
    });
    expect(emailOut.ok).toBe(false);
    expect(emailOut.status).toBe('failed');
    expect(emailOut.isPermanentFailure).toBe(true);

    const waOut = await dispatchWhatsAppChannel({ toPhone: '+919876543210', messageBody: 'Hi' });
    expect(waOut.ok).toBe(false);
    expect(waOut.status).toBe('failed');
    expect(waOut.isPermanentFailure).toBe(true);

    const smsOut = await dispatchSmsChannel({ toPhone: '+919876543210', messageBody: 'Hi' });
    expect(smsOut.ok).toBe(false);
    expect(smsOut.status).toBe('failed');
    expect(smsOut.isPermanentFailure).toBe(true);

    const noDevicePush = await dispatchPushRelayChannel({
      platform: 'browser_push',
      devices: [],
      title: 'T',
      body: 'B',
      actionPath: null,
    });
    expect(noDevicePush.status).toBe('cancelled');
  });

  it('evaluates overnight and daytime quiet-hour windows accurately', () => {
    const lateNight = new Date(2026, 11, 4, 23, 30);
    const earlyMorning = new Date(2026, 11, 4, 6, 45);
    const afternoon = new Date(2026, 11, 4, 14, 0);

    expect(isWithinQuietHours(lateNight, '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours(earlyMorning, '22:00', '08:00')).toBe(true);
    expect(isWithinQuietHours(afternoon, '22:00', '08:00')).toBe(false);
  });

  it('validates templates, rules, schedules, devices, settings, and all 12 reports', () => {
    expect(NOTIFICATION_CHANNELS).toHaveLength(6);
    expect(NOTIFICATION_REPORT_TYPES).toHaveLength(12);

    for (const rt of NOTIFICATION_REPORT_TYPES) {
      expect(notificationReportQuerySchema.parse({ reportType: rt }).reportType).toBe(rt);
    }

    expect(
      upsertNotificationTemplateSchema.parse({
        templateKey: 'amc.expiring',
        name: 'AMC Expiry',
        module: 'amc',
        eventType: 'amc.expiring',
        channel: 'whatsapp',
        language: 'gu',
        subject: 'AMC Reminder',
        body: 'Hello {{customer_name}}',
      }).language,
    ).toBe('gu');

    expect(
      upsertNotificationRuleSchema.parse({
        name: 'Breakdown Escalation',
        module: 'complaints',
        eventType: 'complaint.emergency',
        defaultPriority: 'critical',
        channels: ['in_app', 'email'],
        escalationEnabled: true,
        escalationAfterMinutes: 30,
        escalateToRoles: ['ceo_super_admin'],
      }).escalationEnabled,
    ).toBe(true);

    expect(
      upsertNotificationScheduleSchema.parse({
        name: 'Daily Digest',
        module: 'system',
        eventType: 'system.digest',
        scheduleType: 'daily_digest',
        title: 'Summary',
        message: 'Daily summary check',
        nextRunAt: new Date().toISOString(),
      }).timezone,
    ).toBe('Asia/Kolkata');

    expect(
      registerNotificationDeviceSchema.parse({
        platform: 'android',
        deviceLabel: 'Tech Pixel 8',
        pushToken: 'fcm-token-123456',
      }).platform,
    ).toBe('android');

    expect(updateNotificationSettingsSchema.parse({}).amcReminderDays).toEqual([30, 15, 7, 1, 0]);
  });

  it('verifies enterprise RBAC permissions & SSE hub initialization', () => {
    const permCodes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    for (const reqPerm of [
      'notifications.send',
      'notifications.templates.manage',
      'notifications.rules.manage',
      'notifications.reports.view',
      'notifications.settings.manage',
    ]) {
      expect(permCodes.has(reqPerm)).toBe(true);
    }

    const readonly = INITIAL_ROLES.find((r) => r.code === 'readonly_user');
    expect(readonly?.permissionCodes).not.toContain('notifications.reports.view');
    expect(notificationStreamHub.getActiveConnectionCount()).toBe(0);
  });
});
