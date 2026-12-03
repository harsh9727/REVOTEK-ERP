import { z } from 'zod';

export const NOTIFICATION_CATEGORIES = [
  'amc',
  'customer',
  'documents',
  'task',
  'inventory',
  'purchases',
  'finance',
  'hr',
  'system',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_SEVERITIES = ['info', 'warning', 'critical'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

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
});
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  actionPath: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationFeedResponse {
  items: NotificationItem[];
  unreadCount: number;
}

export interface NotificationPreferenceItem {
  amcExpiryAlerts: boolean;
  amcVisitAlerts?: boolean;
  overdueTaskAlerts: boolean;
  lowStockAlerts: boolean;
  inventoryWorkflowAlerts?: boolean;
  purchaseWorkflowAlerts?: boolean;
  paymentDueAlerts: boolean;
  hrLeaveAlerts: boolean;
  hrExpiryAlerts: boolean;
  payrollAlerts: boolean;
  documentAlerts?: boolean;
  emailDigestEnabled: boolean;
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
