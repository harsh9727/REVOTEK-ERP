import type {
  ReportCategory,
  ReportColumnFormat,
  ReportExecutionStatus,
  ReportExportFormat,
  ReportExportScope,
  ReportScheduleFrequency,
  ReportShareTargetType,
  ReportType,
  ReportVisibility,
} from './reports.enums.js';
import type {
  CustomReportDefinition,
  GlobalReportFilters,
  ReportFilterGroup,
  ReportSettingsConfig,
} from './reports.validators.js';

export interface ReportColumnMeta {
  key: string;
  header: string;
  format?: ReportColumnFormat;
  sortable?: boolean;
  defaultVisible?: boolean;
  isConfidential?: boolean;
}

export type ReportFilterKey =
  | 'dateRange'
  | 'financialYear'
  | 'departmentId'
  | 'employeeId'
  | 'customerId'
  | 'supplierId'
  | 'siteId'
  | 'building'
  | 'elevatorId'
  | 'status'
  | 'priority'
  | 'amountRange'
  | 'createdByUserId';

export interface ReportDefinitionItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: ReportCategory;
  module: string;
  reportType: ReportType;
  isSystem: boolean;
  isTemplate: boolean;
  dataSourceKey: string;
  availableFilters: ReportFilterKey[];
  availableColumns: ReportColumnMeta[];
  requiredPermissions: string[];
  ownerUserId: string | null;
  ownerName: string | null;
  departmentId: string | null;
  visibility: ReportVisibility;
  isConfidential: boolean;
  isActive: boolean;
  isFavorite: boolean;
  lastExecutedAt: string | null;
  executionCount: number;
  definitionJson: CustomReportDefinition | null;
  recordEntityType?: string | null;
  recordRouteBase?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReportDashboardSummary {
  kpis: {
    totalAvailableReports: number;
    reportsGeneratedToday: number;
    scheduledReports: number;
    failedReportJobs: number;
    totalExports: number;
    pendingReportJobs: number;
    mostViewedReportName: string | null;
    mostViewedReportCount: number;
  };
  monthlyGeneration: Array<{ month: string; executions: number; exports: number }>;
  moduleUsage: Array<{ module: string; label: string; count: number }>;
  exportFormatStats: Array<{ format: string; count: number }>;
  topReports: Array<{ reportId: string; code: string; name: string; category: string; count: number }>;
  scheduledVsManual: Array<{ triggerType: string; count: number }>;
  recentActivity: ReportExecutionItem[];
}

export interface ReportExecuteResponse {
  report: ReportDefinitionItem;
  executionId: string;
  columns: ReportColumnMeta[];
  rows: Array<Record<string, unknown>>;
  summary: Array<{ label: string; value: string }>;
  totals: Record<string, number>;
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  unavailableReason?: string | null;
}

export interface ReportExecutionItem {
  id: string;
  reportId: string;
  reportCode: string;
  reportName: string;
  category: ReportCategory;
  scheduleId: string | null;
  triggerType: 'manual' | 'scheduled' | 'api';
  executedByUserId: string | null;
  executedByName: string | null;
  appliedFilters: Record<string, unknown>;
  status: ReportExecutionStatus;
  recordCount: number;
  durationMs: number | null;
  errorMessage: string | null;
  startedAt: string;
  completedAt: string | null;
  createdAt: string;
}

export interface ReportExportItem {
  id: string;
  executionId: string;
  reportId: string;
  reportCode: string;
  reportName: string;
  requestedByUserId: string;
  requestedByName: string | null;
  exportFormat: ReportExportFormat;
  exportScope: ReportExportScope;
  fileName: string;
  fileSizeBytes: number | null;
  mediaAssetId: string | null;
  status: ReportExecutionStatus;
  failureReason: string | null;
  downloadCount: number;
  lastDownloadedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface ReportScheduleItem {
  id: string;
  reportId: string;
  reportCode: string;
  reportName: string;
  name: string;
  frequency: ReportScheduleFrequency;
  executionTime: string;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  intervalDays: number | null;
  timezone: string;
  exportFormat: ReportExportFormat;
  savedFilters: GlobalReportFilters | null;
  isEnabled: boolean;
  isPaused: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  ownerUserId: string;
  ownerName: string | null;
  recipients: Array<{
    id: string;
    recipientType: 'user' | 'external_email';
    userId: string | null;
    userName: string | null;
    email: string | null;
  }>;
  createdAt: string;
}

export interface ReportShareItem {
  id: string;
  reportId: string;
  shareTargetType: ReportShareTargetType;
  targetUserId: string | null;
  targetUserName: string | null;
  targetDepartmentId: string | null;
  targetDepartmentName: string | null;
  targetRoleId: string | null;
  targetRoleName: string | null;
  canEdit: boolean;
  canExport: boolean;
  sharedByUserId: string;
  createdAt: string;
}

export interface ReportSavedFilterItem {
  id: string;
  reportId: string | null;
  userId: string;
  name: string;
  filterConfig: {
    globalFilters?: GlobalReportFilters;
    filterGroup?: ReportFilterGroup;
  };
  isDefault: boolean;
  createdAt: string;
}

export interface BuilderFieldMeta {
  key: string;
  label: string;
  description: string;
  type: 'text' | 'number' | 'currency' | 'date' | 'boolean' | 'enum';
  format: ReportColumnFormat;
  aggregatable: boolean;
  groupable: boolean;
  isConfidential?: boolean;
}

export interface BuilderDataSourceMeta {
  key: string;
  module: string;
  label: string;
  description: string;
  requiredPermissions: string[];
  allowedJoins: Array<{ key: string; label: string; description: string }>;
  fields: BuilderFieldMeta[];
}

export type ReportSettingsResponse = ReportSettingsConfig & {
  companyName: string;
  companyLogoUrl: string | null;
  companyEmail: string | null;
  companyPhone: string | null;
  companyAddress: string | null;
  companyGstin: string | null;
};
