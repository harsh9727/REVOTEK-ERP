import { z } from 'zod';
import {
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_DELIVERY_STATUSES,
  NOTIFICATION_DEVICE_PLATFORMS,
  NOTIFICATION_LANGUAGES,
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_RECIPIENT_TYPES,
  NOTIFICATION_REPORT_TYPES,
  NOTIFICATION_SCHEDULE_TYPES,
  NOTIFICATION_SEVERITIES,
} from './notifications.enums.js';

const optionalBooleanQuery = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => (typeof v === 'boolean' ? v : v === 'true'))
  .optional();

export const updateNotificationPreferencesSchema = z.object({
  amcExpiryAlerts: z.boolean(),
  amcVisitAlerts: z.boolean().default(true),
  overdueTaskAlerts: z.boolean(),
  lowStockAlerts: z.boolean(),
  inventoryWorkflowAlerts: z.boolean().default(true),
  purchaseWorkflowAlerts: z.boolean().default(true),
  paymentDueAlerts: z.boolean(),
  hrLeaveAlerts: z.boolean().default(true),
  hrExpiryAlerts: z.boolean().default(true),
  payrollAlerts: z.boolean().default(true),
  documentAlerts: z.boolean().default(true),
  emailDigestEnabled: z.boolean(),
  // Phase 2 channel, quiet hours, DND & granular preferences
  inAppEnabled: z.boolean().default(true),
  emailEnabled: z.boolean().default(true),
  whatsappEnabled: z.boolean().default(false),
  smsEnabled: z.boolean().default(false),
  pushEnabled: z.boolean().default(false),
  weeklySummaryEnabled: z.boolean().default(false),
  reminderAlertsEnabled: z.boolean().default(true),
  soundEnabled: z.boolean().default(true),
  quietHoursEnabled: z.boolean().default(false),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).default('22:00'),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
  dndUntil: z.string().datetime().nullable().optional(),
  modulePreferences: z.record(z.string(), z.boolean()).default({}),
  eventPreferences: z.record(z.string(), z.boolean()).default({}),
  priorityPreferences: z.record(z.string(), z.boolean()).default({}),
});
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sortBy: z.enum(['createdAt', 'priority', 'category', 'isRead']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  search: z.string().trim().max(120).optional(),
  category: z.enum(NOTIFICATION_CATEGORIES).optional(),
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
  severity: z.enum(NOTIFICATION_SEVERITIES).optional(),
  channel: z.enum(NOTIFICATION_CHANNELS).optional(),
  unreadOnly: optionalBooleanQuery,
  isRead: optionalBooleanQuery,
  isArchived: optionalBooleanQuery,
  scope: z.enum(['all', 'my', 'archived']).default('all'),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  updatedAfter: z.string().datetime({ offset: true }).optional(),
});
export type ListNotificationsQueryInput = z.infer<typeof listNotificationsQuerySchema>;

export const bulkNotificationActionSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(100),
  action: z.enum(['mark_read', 'mark_unread', 'archive', 'unarchive']),
});
export type BulkNotificationActionInput = z.infer<typeof bulkNotificationActionSchema>;

export const updateNotificationSettingsSchema = z.object({
  globalEnabled: z.boolean().default(true),
  inAppEnabled: z.boolean().default(true),
  emailEnabled: z.boolean().default(true),
  whatsappEnabled: z.boolean().default(false),
  smsEnabled: z.boolean().default(false),
  browserPushEnabled: z.boolean().default(false),
  mobilePushEnabled: z.boolean().default(false),
  defaultPriority: z.enum(NOTIFICATION_PRIORITIES).default('normal'),
  amcReminderDays: z.array(z.coerce.number().int().min(0).max(365)).default([30, 15, 7, 1, 0]),
  invoiceReminderDays: z.array(z.coerce.number().int().min(0).max(365)).default([7, 3, 1]),
  supplierBillReminderDays: z.array(z.coerce.number().int().min(0).max(365)).default([7, 3, 1]),
  taskReminderDays: z.array(z.coerce.number().int().min(0).max(365)).default([1]),
  hrDocumentReminderDays: z.array(z.coerce.number().int().min(0).max(365)).default([30, 15, 7]),
  retryMaxAttempts: z.coerce.number().int().min(1).max(10).default(3),
  retryBackoffMinutes: z.coerce.number().int().min(1).max(1440).default(10),
  escalationDefaultMinutes: z.coerce.number().int().min(5).max(10080).default(240),
  quietHoursPolicyEnabled: z.boolean().default(false),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).default('22:00'),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).default('08:00'),
  retentionDays: z.coerce.number().int().min(7).max(1825).default(180),
  enforceCriticalSecurityAlerts: z.boolean().default(true),
  enabledModules: z.record(z.string(), z.boolean()).default({}),
});
export type UpdateNotificationSettingsInput = z.infer<typeof updateNotificationSettingsSchema>;

export const upsertNotificationTemplateSchema = z.object({
  id: z.string().uuid().optional(),
  templateKey: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(160),
  module: z.enum(NOTIFICATION_CATEGORIES),
  eventType: z.string().trim().min(2).max(96),
  channel: z.enum(NOTIFICATION_CHANNELS),
  language: z.enum(NOTIFICATION_LANGUAGES).default('en'),
  subject: z.string().trim().max(240).default(''),
  body: z.string().trim().min(1).max(8000),
  variables: z.array(z.string().trim().min(1).max(64)).default([]),
  isActive: z.boolean().default(true),
});
export type UpsertNotificationTemplateInput = z.infer<typeof upsertNotificationTemplateSchema>;

export const previewNotificationTemplateSchema = z.object({
  subject: z.string().default(''),
  body: z.string().min(1),
  variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export const testSendNotificationTemplateSchema = z.object({
  templateId: z.string().uuid(),
  recipientEmail: z.string().email().optional(),
  recipientPhone: z.string().trim().min(6).max(30).optional(),
  variables: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
});

export const upsertNotificationRuleSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(160),
  module: z.enum(NOTIFICATION_CATEGORIES),
  eventType: z.string().trim().min(2).max(96),
  defaultPriority: z.enum(NOTIFICATION_PRIORITIES).default('normal'),
  channels: z.array(z.enum(NOTIFICATION_CHANNELS)).min(1),
  recipientTypes: z.array(z.enum(NOTIFICATION_RECIPIENT_TYPES)).default(['assigned_employee']),
  roleCodes: z.array(z.string().trim().min(1)).default([]),
  departmentIds: z.array(z.string().uuid()).default([]),
  specificUserIds: z.array(z.string().uuid()).default([]),
  escalationEnabled: z.boolean().default(false),
  escalationAfterMinutes: z.coerce.number().int().min(5).max(10080).default(240),
  escalateToRoles: z.array(z.string().trim().min(1)).default([]),
  cooldownMinutes: z.coerce.number().int().min(0).max(10080).default(0),
  isActive: z.boolean().default(true),
});
export type UpsertNotificationRuleInput = z.infer<typeof upsertNotificationRuleSchema>;

export const upsertNotificationScheduleSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(160),
  module: z.enum(NOTIFICATION_CATEGORIES),
  eventType: z.string().trim().min(2).max(96),
  scheduleType: z.enum(NOTIFICATION_SCHEDULE_TYPES).default('once'),
  priority: z.enum(NOTIFICATION_PRIORITIES).default('normal'),
  channels: z.array(z.enum(NOTIFICATION_CHANNELS)).default(['in_app']),
  recipientRoleCodes: z.array(z.string().trim().min(1)).default([]),
  recipientUserIds: z.array(z.string().uuid()).default([]),
  title: z.string().trim().min(2).max(180),
  message: z.string().trim().min(2).max(4000),
  actionPath: z.string().trim().max(180).nullable().optional(),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  nextRunAt: z.string().datetime(),
  intervalMinutes: z.coerce.number().int().min(5).max(525600).nullable().optional(),
  isPaused: z.boolean().default(false),
});
export type UpsertNotificationScheduleInput = z.infer<typeof upsertNotificationScheduleSchema>;

export const registerNotificationDeviceSchema = z.object({
  platform: z.enum(NOTIFICATION_DEVICE_PLATFORMS),
  deviceId: z.string().trim().min(1).max(128).optional(),
  deviceLabel: z.string().trim().max(120).optional(),
  osVersion: z.string().trim().max(64).optional(),
  deviceModel: z.string().trim().max(120).optional(),
  endpoint: z.string().trim().max(1000).optional(),
  p256dh: z.string().trim().max(500).optional(),
  authKey: z.string().trim().max(500).optional(),
  pushToken: z.string().trim().max(1000).optional(),
  appVersion: z.string().trim().max(40).optional(),
});
export type RegisterNotificationDeviceInput = z.infer<typeof registerNotificationDeviceSchema>;

export const listDeliveryLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  channel: z.enum(NOTIFICATION_CHANNELS).optional(),
  status: z.enum(NOTIFICATION_DELIVERY_STATUSES).optional(),
  failedOnly: optionalBooleanQuery,
  search: z.string().trim().max(120).optional(),
});
export type ListDeliveryLogsQueryInput = z.infer<typeof listDeliveryLogsQuerySchema>;

export const notificationReportQuerySchema = z.object({
  reportType: z.enum(NOTIFICATION_REPORT_TYPES),
  fromDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  toDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  module: z.enum(NOTIFICATION_CATEGORIES).optional(),
  priority: z.enum(NOTIFICATION_PRIORITIES).optional(),
  channel: z.enum(NOTIFICATION_CHANNELS).optional(),
  employeeId: z.string().uuid().optional(),
});
export type NotificationReportQueryInput = z.infer<typeof notificationReportQuerySchema>;
