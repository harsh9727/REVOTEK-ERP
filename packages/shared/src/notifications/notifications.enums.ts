export const NOTIFICATION_CATEGORIES = [
  'amc',
  'customer',
  'documents',
  'task',
  'complaints',
  'inventory',
  'purchases',
  'finance',
  'hr',
  'payroll',
  'crm',
  'system',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_PRIORITIES = [
  'critical',
  'high',
  'medium',
  'normal',
  'low',
] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const NOTIFICATION_CHANNELS = [
  'in_app',
  'email',
  'whatsapp',
  'sms',
  'browser_push',
  'mobile_push',
] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  in_app: 'In-App',
  email: 'Email (SMTP)',
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  browser_push: 'Browser Push',
  mobile_push: 'Mobile Push',
};

export const NOTIFICATION_DELIVERY_STATUSES = [
  'pending',
  'queued',
  'processing',
  'sent',
  'delivered',
  'read',
  'failed',
  'retrying',
  'cancelled',
] as const;
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

export const NOTIFICATION_LANGUAGES = ['en', 'gu'] as const;
export type NotificationLanguage = (typeof NOTIFICATION_LANGUAGES)[number];

export const NOTIFICATION_RECIPIENT_TYPES = [
  'specific_employee',
  'assigned_employee',
  'department',
  'department_manager',
  'hr_manager',
  'finance_manager',
  'purchase_manager',
  'service_manager',
  'ceo',
  'system_admin',
  'custom_user_group',
] as const;
export type NotificationRecipientType = (typeof NOTIFICATION_RECIPIENT_TYPES)[number];

export const NOTIFICATION_SCHEDULE_TYPES = [
  'once',
  'recurring',
  'daily_digest',
  'weekly_summary',
] as const;
export type NotificationScheduleType = (typeof NOTIFICATION_SCHEDULE_TYPES)[number];

export const NOTIFICATION_DEVICE_PLATFORMS = ['web_push', 'android', 'ios'] as const;
export type NotificationDevicePlatform = (typeof NOTIFICATION_DEVICE_PLATFORMS)[number];

export const NOTIFICATION_REPORT_TYPES = [
  'daily_notifications',
  'monthly_notifications',
  'module_wise',
  'employee_wise',
  'priority_wise',
  'channel_delivery',
  'read_vs_unread',
  'failed_notifications',
  'pending_notifications',
  'scheduled_notifications',
  'reminder_history',
  'activity_log',
] as const;
export type NotificationReportType = (typeof NOTIFICATION_REPORT_TYPES)[number];

export const NOTIFICATION_PRIORITY_RANK: Record<NotificationPriority, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  normal: 2,
  low: 1,
};

export function priorityToSeverity(priority: NotificationPriority): NotificationSeverity {
  if (priority === 'critical') return 'critical';
  if (priority === 'high' || priority === 'medium') return 'warning';
  return 'info';
}

export function severityToPriority(severity: NotificationSeverity): NotificationPriority {
  if (severity === 'critical') return 'critical';
  if (severity === 'warning') return 'high';
  return 'normal';
}

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  amc: 'AMC',
  customer: 'Customer',
  documents: 'Documents',
  task: 'Tasks & Service',
  complaints: 'Complaints',
  inventory: 'Inventory',
  purchases: 'Purchases',
  finance: 'Finance',
  hr: 'HR & Attendance',
  payroll: 'Payroll',
  crm: 'CRM',
  system: 'System',
};

export const TEMPLATE_DYNAMIC_VARIABLES = [
  '{{employee_name}}',
  '{{customer_name}}',
  '{{task_title}}',
  '{{invoice_number}}',
  '{{invoice_amount}}',
  '{{due_date}}',
  '{{site_name}}',
  '{{building_name}}',
  '{{elevator_number}}',
  '{{technician_name}}',
  '{{approval_status}}',
  '{{action_url}}',
] as const;

export const REPORT_DOMAINS = [
  'hr',
  'attendance',
  'payroll',
  'tasks',
  'crm',
  'customers',
  'documents',
  'sales',
  'amc',
  'inventory',
  'purchases',
  'finance',
] as const;
export type ReportDomain = (typeof REPORT_DOMAINS)[number];
