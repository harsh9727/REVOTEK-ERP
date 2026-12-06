export const REPORT_CATEGORIES = [
  'hr',
  'attendance',
  'leave',
  'payroll',
  'tasks',
  'crm',
  'customers',
  'sites_elevators',
  'amc',
  'complaints',
  'service',
  'inventory',
  'purchases',
  'finance',
  'documents',
  'notifications',
  'admin',
  'ceo',
  'custom',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_CATEGORY_LABELS: Record<ReportCategory, string> = {
  hr: 'HR Management',
  attendance: 'Attendance',
  leave: 'Leave Management',
  payroll: 'Payroll',
  tasks: 'Task Management',
  crm: 'CRM & Sales',
  customers: 'Customer Management',
  sites_elevators: 'Sites, Buildings & Elevators',
  amc: 'AMC Management',
  complaints: 'Complaints',
  service: 'Service Management',
  inventory: 'Inventory',
  purchases: 'Purchase Management',
  finance: 'Finance & Accounting',
  documents: 'Document Management',
  notifications: 'Notifications',
  admin: 'Administration',
  ceo: 'CEO Business Intelligence',
  custom: 'Custom Reports',
};

export const REPORT_TYPES = [
  'summary',
  'detailed',
  'transaction',
  'analytical',
  'comparison',
  'performance',
  'compliance',
  'financial',
  'custom',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const REPORT_DATE_PRESETS = [
  'all',
  'today',
  'yesterday',
  'this_week',
  'this_month',
  'previous_month',
  'financial_year',
  'custom',
] as const;
export type ReportDatePreset = (typeof REPORT_DATE_PRESETS)[number];

export const REPORT_FILTER_OPERATORS = [
  'eq',
  'neq',
  'contains',
  'not_contains',
  'gt',
  'lt',
  'between',
  'is_empty',
  'is_not_empty',
] as const;
export type ReportFilterOperator = (typeof REPORT_FILTER_OPERATORS)[number];

export const REPORT_COLUMN_FORMATS = [
  'text',
  'date',
  'datetime',
  'currency',
  'percentage',
  'number',
  'boolean',
  'badge',
] as const;
export type ReportColumnFormat = (typeof REPORT_COLUMN_FORMATS)[number];

export const REPORT_AGGREGATIONS = ['none', 'sum', 'count', 'avg', 'min', 'max'] as const;
export type ReportAggregation = (typeof REPORT_AGGREGATIONS)[number];

export const REPORT_EXPORT_FORMATS = ['pdf', 'xlsx', 'csv'] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

export const REPORT_EXPORT_SCOPES = [
  'current_page',
  'selected_rows',
  'filtered',
  'full',
] as const;
export type ReportExportScope = (typeof REPORT_EXPORT_SCOPES)[number];

export const REPORT_EXECUTION_STATUSES = [
  'pending',
  'processing',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const;
export type ReportExecutionStatus = (typeof REPORT_EXECUTION_STATUSES)[number];

export const REPORT_SCHEDULE_FREQUENCIES = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'custom',
] as const;
export type ReportScheduleFrequency = (typeof REPORT_SCHEDULE_FREQUENCIES)[number];

export const REPORT_VISIBILITIES = ['private', 'shared', 'department', 'company'] as const;
export type ReportVisibility = (typeof REPORT_VISIBILITIES)[number];

export const REPORT_SHARE_TARGET_TYPES = ['user', 'department', 'role'] as const;
export type ReportShareTargetType = (typeof REPORT_SHARE_TARGET_TYPES)[number];
