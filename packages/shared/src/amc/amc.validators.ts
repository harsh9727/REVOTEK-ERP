import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  AMC_BILLING_FREQUENCIES,
  AMC_BILLING_MILESTONE_STATUSES,
  AMC_CONTRACT_TYPES,
  AMC_DISCOUNT_TYPES,
  AMC_PLAN_TYPES,
  AMC_RENEWAL_FOLLOWUP_STATUSES,
  AMC_REPORT_TYPES,
  AMC_SERVICE_SCHEDULE_MODES,
  AMC_STATUSES,
  AMC_VISIT_FREQUENCIES,
  AMC_VISIT_STATUSES,
  AMC_VISIT_TYPES,
} from './amc.enums.js';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');
const optionalIsoDateSchema = isoDateSchema.nullable().optional().or(z.literal(''));
const optionalUuidSchema = z.string().uuid().nullable().optional().or(z.literal(''));

export const amcPackageChecklistItemSchema = z.object({
  title: z.string().trim().min(2).max(200),
  required: z.boolean().default(true),
  requiresPhoto: z.boolean().default(false),
});

export const createAmcPackageSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Package code must use uppercase letters, numbers, - or _'),
  name: z.string().trim().min(2, 'Package name is required').max(150),
  planType: z.enum(AMC_PLAN_TYPES),
  defaultBillingFrequency: z.enum(AMC_BILLING_FREQUENCIES).default('quarterly'),
  defaultVisitFrequency: z.enum(AMC_VISIT_FREQUENCIES).default('monthly'),
  defaultDurationMonths: z.number().int().min(1).max(60).default(12),
  defaultPricePerElevator: z.number().nonnegative().default(0),
  defaultTaxRatePercent: z.number().min(0).max(50).default(18),
  sparePartsIncluded: z.boolean().default(false),
  emergencyCalloutIncluded: z.boolean().default(true),
  includedCalloutsCount: z.number().int().min(0).max(999).default(0),
  responseSlaHours: z.number().int().min(1).max(240).default(4),
  resolutionSlaHours: z.number().int().min(1).max(720).default(24),
  scopeSummary: z.string().trim().max(2000).optional().or(z.literal('')),
  exclusionsSummary: z.string().trim().max(2000).optional().or(z.literal('')),
  termsAndConditions: z.string().trim().max(4000).optional().or(z.literal('')),
  defaultChecklistItems: z.array(amcPackageChecklistItemSchema).max(40).default([]),
  isActive: z.boolean().default(true),
});
export type CreateAmcPackageInput = z.infer<typeof createAmcPackageSchema>;

export const updateAmcPackageSchema = createAmcPackageSchema.partial();
export type UpdateAmcPackageInput = z.infer<typeof updateAmcPackageSchema>;

export const createAmcContractSchema = z
  .object({
    customerId: z.string().uuid('Select a customer'),
    siteId: z.string().uuid('Select a site'),
    buildingId: optionalUuidSchema,
    packageId: optionalUuidSchema,
    contractType: z.enum(AMC_CONTRACT_TYPES).default('new'),
    planType: z.enum(AMC_PLAN_TYPES),
    billingFrequency: z.enum(AMC_BILLING_FREQUENCIES),
    visitFrequency: z.enum(AMC_VISIT_FREQUENCIES),
    customVisitIntervalDays: z.number().int().min(1).max(365).nullable().optional(),
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    status: z.enum(['draft', 'pending_approval', 'active']).optional(),
    baseAmount: z.number().nonnegative().optional(),
    discountType: z.enum(AMC_DISCOUNT_TYPES).default('none'),
    discountValue: z.number().nonnegative().default(0),
    taxRatePercent: z.number().min(0).max(50).default(18),
    isInterstateGst: z.boolean().default(false),
    contractValue: z.number().nonnegative().optional(),
    elevatorIds: z.array(z.string().uuid()).min(1, 'Select at least one elevator'),
    technicianEmployeeId: optionalUuidSchema,
    backupTechnicianEmployeeId: optionalUuidSchema,
    salesOwnerId: optionalUuidSchema,
    supervisorEmployeeId: optionalUuidSchema,
    sparePartsIncluded: z.boolean().optional(),
    emergencyCalloutIncluded: z.boolean().default(true),
    includedCalloutsCount: z.number().int().min(0).max(999).default(0),
    responseSlaHours: z.number().int().min(1).max(240).default(4),
    resolutionSlaHours: z.number().int().min(1).max(720).default(24),
    preferredVisitDay: z.number().int().min(1).max(28).nullable().optional(),
    scheduleMode: z.enum(AMC_SERVICE_SCHEDULE_MODES).default('per_elevator'),
    autoRenewal: z.boolean().default(false),
    autoGenerateVisits: z.boolean().default(true),
    autoGenerateBilling: z.boolean().default(true),
    checklistTemplateId: optionalUuidSchema,
    sourceEstimateId: optionalUuidSchema,
    sourceAmcOpportunityId: optionalUuidSchema,
    signedDocumentMediaId: optionalUuidSchema,
    coverageScope: z.string().trim().max(3000).optional().or(z.literal('')),
    exclusions: z.string().trim().max(3000).optional().or(z.literal('')),
    paymentTerms: z.string().trim().max(1000).optional().or(z.literal('')),
    slaNotes: z.string().trim().max(1000).optional().or(z.literal('')),
    notes: z.string().trim().max(2000).optional().or(z.literal('')),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  })
  .refine(
    (d) => (d.baseAmount !== undefined && d.baseAmount > 0) || (d.contractValue !== undefined && d.contractValue > 0),
    {
      message: 'Provide contract value or base amount greater than 0',
      path: ['contractValue'],
    },
  );
export type CreateAmcContractInput = z.infer<typeof createAmcContractSchema>;

export const updateAmcContractSchema = z
  .object({
    siteId: z.string().uuid().optional(),
    buildingId: optionalUuidSchema,
    packageId: optionalUuidSchema,
    planType: z.enum(AMC_PLAN_TYPES).optional(),
    billingFrequency: z.enum(AMC_BILLING_FREQUENCIES).optional(),
    visitFrequency: z.enum(AMC_VISIT_FREQUENCIES).optional(),
    customVisitIntervalDays: z.number().int().min(1).max(365).nullable().optional(),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    baseAmount: z.number().nonnegative().optional(),
    discountType: z.enum(AMC_DISCOUNT_TYPES).optional(),
    discountValue: z.number().nonnegative().optional(),
    taxRatePercent: z.number().min(0).max(50).optional(),
    isInterstateGst: z.boolean().optional(),
    contractValue: z.number().positive().optional(),
    elevatorIds: z.array(z.string().uuid()).min(1).optional(),
    technicianEmployeeId: optionalUuidSchema,
    backupTechnicianEmployeeId: optionalUuidSchema,
    salesOwnerId: optionalUuidSchema,
    supervisorEmployeeId: optionalUuidSchema,
    sparePartsIncluded: z.boolean().optional(),
    emergencyCalloutIncluded: z.boolean().optional(),
    includedCalloutsCount: z.number().int().min(0).max(999).optional(),
    responseSlaHours: z.number().int().min(1).max(240).optional(),
    resolutionSlaHours: z.number().int().min(1).max(720).optional(),
    preferredVisitDay: z.number().int().min(1).max(28).nullable().optional(),
    autoRenewal: z.boolean().optional(),
    checklistTemplateId: optionalUuidSchema,
    signedDocumentMediaId: optionalUuidSchema,
    coverageScope: z.string().trim().max(3000).optional().or(z.literal('')),
    exclusions: z.string().trim().max(3000).optional().or(z.literal('')),
    paymentTerms: z.string().trim().max(1000).optional().or(z.literal('')),
    slaNotes: z.string().trim().max(1000).optional().or(z.literal('')),
    status: z.enum(AMC_STATUSES).optional(),
    notes: z.string().trim().max(2000).optional().or(z.literal('')),
    amendmentReason: z.string().trim().max(500).optional().or(z.literal('')),
    reconcileFutureVisits: z.boolean().default(true),
  })
  .refine((d) => !d.startDate || !d.endDate || d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });
export type UpdateAmcContractInput = z.infer<typeof updateAmcContractSchema>;

export const transitionAmcContractStatusSchema = z.object({
  toStatus: z.enum(AMC_STATUSES),
  reason: z.string().trim().min(3, 'Reason is required for status change').max(500),
  effectiveDate: optionalIsoDateSchema,
});
export type TransitionAmcContractStatusInput = z.infer<typeof transitionAmcContractStatusSchema>;

export const amendAmcContractSchema = z.object({
  amendmentType: z.enum([
    'add_elevator',
    'remove_elevator',
    'extend_term',
    'change_frequency',
    'price_revision',
    'change_technician',
    'scope_update',
  ]),
  summary: z.string().trim().min(3, 'Amendment summary is required').max(500),
  addElevatorIds: z.array(z.string().uuid()).default([]),
  removeElevatorIds: z.array(z.string().uuid()).default([]),
  newEndDate: optionalIsoDateSchema,
  newVisitFrequency: z.enum(AMC_VISIT_FREQUENCIES).optional(),
  newContractValue: z.number().positive().optional(),
  newTechnicianEmployeeId: optionalUuidSchema,
  reconcileFutureVisits: z.boolean().default(true),
  recalculateBilling: z.boolean().default(false),
});
export type AmendAmcContractInput = z.infer<typeof amendAmcContractSchema>;

export const renewAmcContractSchema = z
  .object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
    planType: z.enum(AMC_PLAN_TYPES).optional(),
    billingFrequency: z.enum(AMC_BILLING_FREQUENCIES).optional(),
    visitFrequency: z.enum(AMC_VISIT_FREQUENCIES).optional(),
    contractValue: z.number().positive('Contract value must be positive').optional(),
    baseAmount: z.number().positive().optional(),
    taxRatePercent: z.number().min(0).max(50).optional(),
    escalationPercent: z.number().min(-50).max(200).optional(),
    elevatorIds: z.array(z.string().uuid()).min(1).optional(),
    technicianEmployeeId: optionalUuidSchema,
    notes: z.string().trim().max(2000).optional().or(z.literal('')),
    autoGenerateVisits: z.boolean().default(true),
    autoGenerateBilling: z.boolean().default(true),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });
export type RenewAmcContractInput = z.infer<typeof renewAmcContractSchema>;

export const amcRenewalFollowupSchema = z.object({
  status: z.enum(AMC_RENEWAL_FOLLOWUP_STATUSES),
  followupDate: optionalIsoDateSchema,
  proposedValue: z.number().nonnegative().nullable().optional(),
  lostReason: z.string().trim().max(300).optional().or(z.literal('')),
  notes: z.string().trim().max(1500).optional().or(z.literal('')),
  ownerEmployeeId: optionalUuidSchema,
});
export type AmcRenewalFollowupInput = z.infer<typeof amcRenewalFollowupSchema>;

export const generateAmcVisitsSchema = z.object({
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
  visitType: z.enum(AMC_VISIT_TYPES).default('preventive_maintenance'),
  elevatorIds: z.array(z.string().uuid()).optional(),
  shiftHolidays: z.boolean().default(true),
  createTasksForDueDays: z.number().int().min(0).max(90).optional(),
});
export type GenerateAmcVisitsInput = z.infer<typeof generateAmcVisitsSchema>;

export const assignAmcVisitSchema = z.object({
  technicianEmployeeId: z.string().uuid('Select a technician'),
  scheduledDate: optionalIsoDateSchema,
  rescheduleReason: z.string().trim().max(500).optional().or(z.literal('')),
  createFieldTask: z.boolean().default(true),
  applyToVisitGroup: z.boolean().default(false),
});
export type AssignAmcVisitInput = z.infer<typeof assignAmcVisitSchema>;

export const updateAmcVisitSchema = z.object({
  status: z.enum(AMC_VISIT_STATUSES),
  scheduledDate: isoDateSchema.optional(),
  completedDate: optionalIsoDateSchema,
  technicianEmployeeId: optionalUuidSchema,
  assignedEmployeeId: optionalUuidSchema,
  rescheduleReason: z.string().trim().max(500).optional().or(z.literal('')),
  technicianSummary: z.string().trim().max(2000).optional().or(z.literal('')),
  elevatorConditionOnExit: z.string().trim().max(500).optional().or(z.literal('')),
  verificationRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
  checklistSummary: z.record(z.unknown()).nullable().optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type UpdateAmcVisitInput = z.infer<typeof updateAmcVisitSchema>;

export const generateAmcBillingMilestoneInvoiceSchema = z.object({
  issueDate: optionalIsoDateSchema,
  dueDate: optionalIsoDateSchema,
  issueImmediately: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type GenerateAmcBillingMilestoneInvoiceInput = z.infer<
  typeof generateAmcBillingMilestoneInvoiceSchema
>;

export const createAmcBillingMilestoneSchema = z.object({
  milestoneLabel: z.string().trim().min(2).max(120),
  dueDate: isoDateSchema,
  amountBeforeTax: z.number().positive('Amount must be greater than 0'),
  taxRatePercent: z.number().min(0).max(50).default(18),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateAmcBillingMilestoneInput = z.infer<typeof createAmcBillingMilestoneSchema>;

export const amcSettingsSchema = z.object({
  defaultTaxRatePercent: z.number().min(0).max(50).default(18),
  defaultResponseSlaHours: z.number().int().min(1).max(240).default(4),
  defaultResolutionSlaHours: z.number().int().min(1).max(720).default(24),
  defaultGraceDaysAfterExpiry: z.number().int().min(0).max(90).default(7),
  reminderLeadDays: z.array(z.number().int().min(1).max(180)).min(1).max(10).default([60, 30, 15, 7, 1]),
  autoGenerateVisitsOnActivation: z.boolean().default(true),
  autoDispatchTaskDaysBefore: z.number().int().min(0).max(30).default(7),
  skipSundaysOnSchedule: z.boolean().default(true),
  skipCompanyHolidaysOnSchedule: z.boolean().default(true),
  requireApprovalForDiscountPercentAbove: z.number().min(0).max(100).default(15),
  defaultScheduleMode: z.enum(AMC_SERVICE_SCHEDULE_MODES).default('per_elevator'),
  defaultTermsAndConditions: z.string().trim().max(5000).optional().or(z.literal('')),
});
export type AmcSettingsInput = z.infer<typeof amcSettingsSchema>;

export const listAmcContractsQuerySchema = paginationQuerySchema.extend({
  filter: z
    .enum(['all', 'active', 'expiring', 'expiring_30', 'expiring_60', 'expiring_90', 'expired', 'draft', 'on_hold', 'renewed'])
    .default('all'),
  status: z.enum(['all', ...AMC_STATUSES]).default('all'),
  planType: z.enum(['all', ...AMC_PLAN_TYPES]).default('all'),
  billingFrequency: z.enum(['all', ...AMC_BILLING_FREQUENCIES]).default('all'),
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  technicianEmployeeId: optionalUuidSchema,
  salesOwnerId: optionalUuidSchema,
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  startFrom: optionalIsoDateSchema,
  startTo: optionalIsoDateSchema,
  endFrom: optionalIsoDateSchema,
  endTo: optionalIsoDateSchema,
});
export type ListAmcContractsQuery = z.infer<typeof listAmcContractsQuerySchema>;

export const listAmcVisitsQuerySchema = paginationQuerySchema.extend({
  contractId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  elevatorId: optionalUuidSchema,
  technicianEmployeeId: optionalUuidSchema,
  visitType: z.enum(['all', ...AMC_VISIT_TYPES]).default('all'),
  status: z.enum(['all', ...AMC_VISIT_STATUSES]).default('all'),
  overdueOnly: z.coerce.boolean().default(false),
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
  updatedAfter: z.string().datetime({ offset: true }).optional(),
});
export type ListAmcVisitsQuery = z.infer<typeof listAmcVisitsQuerySchema>;

export const amcCalendarQuerySchema = z.object({
  fromDate: isoDateSchema,
  toDate: isoDateSchema,
  technicianEmployeeId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  siteId: optionalUuidSchema,
  status: z.enum(['all', ...AMC_VISIT_STATUSES]).default('all'),
});
export type AmcCalendarQuery = z.infer<typeof amcCalendarQuerySchema>;

export const amcReportQuerySchema = z.object({
  reportType: z.enum(AMC_REPORT_TYPES).default('active_contracts'),
  fromDate: optionalIsoDateSchema,
  toDate: optionalIsoDateSchema,
  customerId: optionalUuidSchema,
  technicianEmployeeId: optionalUuidSchema,
  planType: z.enum(['all', ...AMC_PLAN_TYPES]).default('all'),
});
export type AmcReportQuery = z.infer<typeof amcReportQuerySchema>;

export const listAmcBillingMilestonesQuerySchema = paginationQuerySchema.extend({
  contractId: optionalUuidSchema,
  customerId: optionalUuidSchema,
  status: z.enum(['all', ...AMC_BILLING_MILESTONE_STATUSES]).default('all'),
  overdueOnly: z.coerce.boolean().default(false),
});
export type ListAmcBillingMilestonesQuery = z.infer<typeof listAmcBillingMilestonesQuerySchema>;

export const checkAmcCoverageQuerySchema = z.object({
  customerId: z.string().uuid(),
  siteId: z.string().uuid(),
  elevatorId: optionalUuidSchema,
  incidentDate: optionalIsoDateSchema,
});
export type CheckAmcCoverageQuery = z.infer<typeof checkAmcCoverageQuerySchema>;
