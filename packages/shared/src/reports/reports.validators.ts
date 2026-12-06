import { z } from 'zod';
import {
  REPORT_AGGREGATIONS,
  REPORT_CATEGORIES,
  REPORT_COLUMN_FORMATS,
  REPORT_DATE_PRESETS,
  REPORT_EXPORT_FORMATS,
  REPORT_EXPORT_SCOPES,
  REPORT_FILTER_OPERATORS,
  REPORT_SCHEDULE_FREQUENCIES,
  REPORT_SHARE_TARGET_TYPES,
  REPORT_TYPES,
  REPORT_VISIBILITIES,
} from './reports.enums.js';

export const reportFilterConditionSchema = z.object({
  field: z.string().trim().min(1).max(80),
  operator: z.enum(REPORT_FILTER_OPERATORS),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
  valueTo: z.union([z.string(), z.number(), z.null()]).optional(),
});

export const reportFilterGroupSchema = z.object({
  conjunction: z.enum(['AND', 'OR']).default('AND'),
  conditions: z.array(reportFilterConditionSchema).max(20).default([]),
});

export const globalReportFiltersSchema = z.object({
  datePreset: z.enum(REPORT_DATE_PRESETS).optional().default('all'),
  fromDate: z.string().trim().max(20).optional().or(z.literal('')),
  toDate: z.string().trim().max(20).optional().or(z.literal('')),
  financialYear: z.string().trim().max(12).optional().or(z.literal('')),
  departmentId: z.string().uuid().optional().or(z.literal('')),
  employeeId: z.string().uuid().optional().or(z.literal('')),
  customerId: z.string().uuid().optional().or(z.literal('')),
  supplierId: z.string().uuid().optional().or(z.literal('')),
  siteId: z.string().uuid().optional().or(z.literal('')),
  building: z.string().trim().max(120).optional().or(z.literal('')),
  elevatorId: z.string().uuid().optional().or(z.literal('')),
  status: z.string().trim().max(64).optional().or(z.literal('')),
  priority: z.string().trim().max(64).optional().or(z.literal('')),
  minAmount: z.number().optional(),
  maxAmount: z.number().optional(),
  createdByUserId: z.string().uuid().optional().or(z.literal('')),
});

export const listReportLibraryQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.enum(REPORT_CATEGORIES).optional(),
  module: z.string().trim().max(64).optional(),
  reportType: z.enum(REPORT_TYPES).optional(),
  onlyFavorites: z.coerce.boolean().optional(),
  onlyRecent: z.coerce.boolean().optional(),
  onlyCustom: z.coerce.boolean().optional(),
  onlyTemplates: z.coerce.boolean().optional(),
  onlyMine: z.coerce.boolean().optional(),
  includeInactive: z.coerce.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const reportExecuteInputSchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(25),
  sortBy: z.string().trim().max(80).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  search: z.string().trim().max(160).optional(),
  globalFilters: globalReportFiltersSchema.optional(),
  filterGroup: reportFilterGroupSchema.optional(),
  selectedIds: z.array(z.string().trim().min(1).max(100)).max(500).optional(),
  savedFilterId: z.string().uuid().optional(),
});

export const customReportColumnConfigSchema = z.object({
  field: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(120),
  format: z.enum(REPORT_COLUMN_FORMATS).default('text'),
  visible: z.boolean().default(true),
  aggregation: z.enum(REPORT_AGGREGATIONS).default('none'),
  order: z.number().int().min(0).max(100).default(0),
});

export const customReportDefinitionSchema = z.object({
  dataSourceKey: z.string().trim().min(1).max(80),
  joins: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  columns: z.array(customReportColumnConfigSchema).min(1).max(40),
  filterGroup: reportFilterGroupSchema.optional(),
  groupBy: z.string().trim().max(80).nullable().optional(),
  groupByMonthField: z.string().trim().max(80).nullable().optional(),
  includeSubtotals: z.boolean().default(false),
  includeGrandTotals: z.boolean().default(true),
  defaultSortBy: z.string().trim().max(80).optional(),
  defaultSortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const createCustomReportSchema = z.object({
  name: z.string().trim().min(3).max(160),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  category: z.enum(REPORT_CATEGORIES).default('custom'),
  reportType: z.enum(REPORT_TYPES).default('custom'),
  isTemplate: z.boolean().default(false),
  visibility: z.enum(REPORT_VISIBILITIES).default('private'),
  departmentId: z.string().uuid().nullable().optional(),
  isConfidential: z.boolean().default(false),
  definition: customReportDefinitionSchema,
});

export const updateCustomReportSchema = createCustomReportSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const saveReportFilterSchema = z.object({
  reportId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(2).max(100),
  filterConfig: z.object({
    globalFilters: globalReportFiltersSchema.optional(),
    filterGroup: reportFilterGroupSchema.optional(),
  }),
  isDefault: z.boolean().default(false),
});

export const reportExportRequestSchema = z.object({
  exportFormat: z.enum(REPORT_EXPORT_FORMATS),
  exportScope: z.enum(REPORT_EXPORT_SCOPES).default('filtered'),
  executeInput: reportExecuteInputSchema.optional(),
  background: z.boolean().default(false),
});

export const createReportScheduleSchema = z.object({
  reportId: z.string().uuid(),
  name: z.string().trim().min(3).max(160),
  frequency: z.enum(REPORT_SCHEDULE_FREQUENCIES),
  executionTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM 24-hour format').default('08:00'),
  dayOfWeek: z.number().int().min(0).max(6).nullable().optional(),
  dayOfMonth: z.number().int().min(1).max(28).nullable().optional(),
  intervalDays: z.number().int().min(1).max(365).nullable().optional(),
  timezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  exportFormat: z.enum(REPORT_EXPORT_FORMATS).default('pdf'),
  savedFilters: globalReportFiltersSchema.optional(),
  isEnabled: z.boolean().default(true),
  recipients: z
    .array(
      z.object({
        recipientType: z.enum(['user', 'external_email']),
        userId: z.string().uuid().nullable().optional(),
        email: z.string().email().nullable().optional(),
      }),
    )
    .min(1, 'At least one recipient is required')
    .max(30),
});

export const updateReportScheduleSchema = createReportScheduleSchema.partial();

export const reportShareInputSchema = z.object({
  shareTargetType: z.enum(REPORT_SHARE_TARGET_TYPES),
  targetUserId: z.string().uuid().nullable().optional(),
  targetDepartmentId: z.string().uuid().nullable().optional(),
  targetRoleId: z.string().uuid().nullable().optional(),
  canEdit: z.boolean().default(false),
  canExport: z.boolean().default(true),
});

export const updateReportSettingsSchema = z.object({
  headerText: z.string().trim().max(240).optional().or(z.literal('')),
  footerText: z.string().trim().max(240).optional().or(z.literal('')),
  dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY']).default('DD MMM YYYY'),
  currencySymbol: z.string().trim().min(1).max(8).default('₹'),
  financialYearStartMonth: z.number().int().min(1).max(12).default(4),
  defaultExportFormat: z.enum(REPORT_EXPORT_FORMATS).default('pdf'),
  defaultPageSize: z.enum(['A4', 'LETTER', 'LEGAL']).default('A4'),
  pdfOrientation: z.enum(['portrait', 'landscape', 'auto']).default('auto'),
  includeCompanyLogo: z.boolean().default(true),
  includeConfidentialityLabel: z.boolean().default(true),
  excelFreezeHeader: z.boolean().default(true),
  excelAutoFilter: z.boolean().default(true),
  fileNamePrefix: z.string().trim().min(2).max(40).default('revotek'),
  retentionDays: z.number().int().min(7).max(3650).default(90),
  syncExportMaxRows: z.number().int().min(100).max(10000).default(1500),
  maxExportRows: z.number().int().min(500).max(100000).default(25000),
  defaultScheduleTimezone: z.string().trim().min(2).max(64).default('Asia/Kolkata'),
  allowExternalScheduleEmails: z.boolean().default(false),
  allowUserReportSharing: z.boolean().default(true),
});

export type ReportFilterCondition = z.infer<typeof reportFilterConditionSchema>;
export type ReportFilterGroup = z.infer<typeof reportFilterGroupSchema>;
export type GlobalReportFilters = z.infer<typeof globalReportFiltersSchema>;
export type ListReportLibraryQuery = z.infer<typeof listReportLibraryQuerySchema>;
export type ReportExecuteInput = z.infer<typeof reportExecuteInputSchema>;
export type CustomReportColumnConfig = z.infer<typeof customReportColumnConfigSchema>;
export type CustomReportDefinition = z.infer<typeof customReportDefinitionSchema>;
export type CreateCustomReportInput = z.infer<typeof createCustomReportSchema>;
export type UpdateCustomReportInput = z.infer<typeof updateCustomReportSchema>;
export type SaveReportFilterInput = z.infer<typeof saveReportFilterSchema>;
export type ReportExportRequestInput = z.infer<typeof reportExportRequestSchema>;
export type CreateReportScheduleInput = z.infer<typeof createReportScheduleSchema>;
export type UpdateReportScheduleInput = z.infer<typeof updateReportScheduleSchema>;
export type ReportShareInput = z.infer<typeof reportShareInputSchema>;
export type ReportSettingsConfig = z.infer<typeof updateReportSettingsSchema>;
