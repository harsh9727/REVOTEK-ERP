import type {
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationDevicePlatform,
  NotificationLanguage,
  NotificationPriority,
  NotificationRecipientType,
  NotificationReportType,
  NotificationScheduleType,
  NotificationSeverity,
  ReportDomain,
} from './notifications.enums.js';

export interface NotificationItem {
  id: string;
  recipientUserId?: string | null;
  category: NotificationCategory;
  module?: string;
  eventType?: string | null;
  severity: NotificationSeverity;
  priority?: NotificationPriority;
  title: string;
  message: string;
  actionPath: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  isRead: boolean;
  readAt: string | null;
  isArchived?: boolean;
  archivedAt?: string | null;
  canOpenRelatedRecord?: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface NotificationFeedPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface NotificationFeedResponse {
  items: NotificationItem[];
  unreadCount: number;
  totalItems?: number;
  pagination?: NotificationFeedPagination;
}

export interface NotificationUnreadCountResponse {
  unreadCount: number;
  criticalUnreadCount: number;
}

export interface NotificationPreferenceItem {
  amcExpiryAlerts: boolean;
  amcVisitAlerts: boolean;
  overdueTaskAlerts: boolean;
  lowStockAlerts: boolean;
  inventoryWorkflowAlerts: boolean;
  purchaseWorkflowAlerts: boolean;
  paymentDueAlerts: boolean;
  hrLeaveAlerts: boolean;
  hrExpiryAlerts: boolean;
  payrollAlerts: boolean;
  documentAlerts: boolean;
  emailDigestEnabled: boolean;
  inAppEnabled?: boolean;
  emailEnabled?: boolean;
  whatsappEnabled?: boolean;
  smsEnabled?: boolean;
  pushEnabled?: boolean;
  weeklySummaryEnabled?: boolean;
  reminderAlertsEnabled?: boolean;
  soundEnabled?: boolean;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  dndUntil?: string | null;
  modulePreferences?: Record<string, boolean>;
  eventPreferences?: Record<string, boolean>;
  priorityPreferences?: Record<string, boolean>;
}

export interface NotificationProviderReadiness {
  smtpConfigured: boolean;
  whatsappConfigured: boolean;
  smsConfigured: boolean;
  browserPushConfigured: boolean;
  mobilePushConfigured: boolean;
  vapidPublicKey: string | null;
}

export interface NotificationSettingsItem {
  globalEnabled: boolean;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  smsEnabled: boolean;
  browserPushEnabled: boolean;
  mobilePushEnabled: boolean;
  defaultPriority: NotificationPriority;
  amcReminderDays: number[];
  invoiceReminderDays: number[];
  supplierBillReminderDays: number[];
  taskReminderDays: number[];
  hrDocumentReminderDays: number[];
  retryMaxAttempts: number;
  retryBackoffMinutes: number;
  escalationDefaultMinutes: number;
  quietHoursPolicyEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  retentionDays: number;
  enforceCriticalSecurityAlerts: boolean;
  enabledModules: Record<string, boolean>;
  providers?: NotificationProviderReadiness;
}

export interface NotificationTemplateItem {
  id: string;
  templateKey: string;
  name: string;
  module: NotificationCategory;
  eventType: string;
  channel: NotificationChannel;
  language: NotificationLanguage;
  subject: string;
  body: string;
  variables: string[];
  isActive: boolean;
  isSystemDefault: boolean;
  updatedAt: string;
}

export interface NotificationRuleItem {
  id: string;
  name: string;
  module: NotificationCategory;
  eventType: string;
  defaultPriority: NotificationPriority;
  channels: NotificationChannel[];
  recipientTypes: NotificationRecipientType[];
  roleCodes: string[];
  departmentIds: string[];
  specificUserIds: string[];
  escalationEnabled: boolean;
  escalationAfterMinutes: number;
  escalateToRoles: string[];
  cooldownMinutes: number;
  isActive: boolean;
  updatedAt: string;
}

export interface NotificationDeliveryLogItem {
  id: string;
  notificationId: string;
  notificationTitle?: string;
  module?: string;
  priority?: NotificationPriority;
  recipientUserId: string | null;
  recipientName?: string | null;
  targetAddress: string | null;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  providerName: string | null;
  providerMessageId: string | null;
  attempts: number;
  maxAttempts: number;
  lastAttemptAt: string | null;
  nextRetryAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failureReason: string | null;
  isPermanentFailure: boolean;
  createdAt: string;
}

export interface NotificationScheduleItem {
  id: string;
  name: string;
  module: NotificationCategory;
  eventType: string;
  scheduleType: NotificationScheduleType;
  priority: NotificationPriority;
  channels: NotificationChannel[];
  recipientRoleCodes: string[];
  recipientUserIds: string[];
  title: string;
  message: string;
  actionPath: string | null;
  timezone: string;
  nextRunAt: string;
  lastRunAt: string | null;
  lastStatus: string | null;
  intervalMinutes: number | null;
  isPaused: boolean;
  updatedAt: string;
}

export interface NotificationJobRunItem {
  id: string;
  scheduleId: string | null;
  jobType: string;
  status: string;
  processedCount: number;
  createdCount: number;
  failureCount: number;
  errorSummary: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface NotificationUserDeviceItem {
  id: string;
  platform: NotificationDevicePlatform;
  deviceId?: string | null;
  deviceLabel: string | null;
  osVersion?: string | null;
  deviceModel?: string | null;
  endpointMasked: string | null;
  appVersion: string | null;
  isActive: boolean;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface NotificationDashboardData {
  kpis: {
    totalNotifications: number;
    unreadNotifications: number;
    readNotifications: number;
    criticalNotifications: number;
    pendingDeliveries: number;
    scheduledJobs: number;
    sentDeliveries: number;
    deliveredCount: number;
    failedDeliveries: number;
  };
  charts: {
    dailyTrend: Array<{ date: string; total: number; critical: number }>;
    byModule: Array<{ module: string; count: number }>;
    byPriority: Array<{ priority: string; count: number }>;
    byChannel: Array<{ channel: string; sent: number; delivered: number; failed: number }>;
    readVsUnread: Array<{ name: string; value: number }>;
    failedAnalysis: Array<{ reason: string; count: number }>;
  };
}

export interface NotificationReportDataset {
  reportType: NotificationReportType;
  title: string;
  description: string;
  columns: ReportTableColumn[];
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}

export interface ReportTableColumn {
  key: string;
  header: string;
}

export interface ReportDataset {
  domain: ReportDomain;
  title: string;
  description: string;
  columns: ReportTableColumn[];
  rows: Array<Record<string, string | number>>;
  summary: Array<{ label: string; value: string }>;
}
