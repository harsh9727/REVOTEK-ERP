import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  AMC_OPPORTUNITY_STATUSES,
  COMMUNICATION_TYPES,
  CRM_CUSTOMER_TYPES,
  CRM_DASHBOARD_PRESETS,
  CRM_PRIORITIES,
  ENQUIRY_CATEGORIES,
  ENQUIRY_STAGES,
  FOLLOW_UP_STATUSES,
  FOLLOW_UP_TYPES,
  LEAD_REQUIREMENT_TYPES,
  LEAD_STAGES,
  LOST_REASON_CATEGORIES,
  PIPELINE_STAGES,
  SITE_VISIT_PURPOSES,
  SITE_VISIT_STATUSES,
} from './crm.enums.js';

const optionalDateStr = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

const optionalUuid = z.string().uuid().nullable().optional().or(z.literal(''));

export const createLeadSourceSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Use uppercase letters, numbers, hyphens, or underscores'),
  name: z.string().trim().min(2, 'Source name is required').max(120),
  isActive: z.boolean(),
});
export type CreateLeadSourceInput = z.infer<typeof createLeadSourceSchema>;
export const updateLeadSourceSchema = createLeadSourceSchema.partial();
export type UpdateLeadSourceInput = z.infer<typeof updateLeadSourceSchema>;

export const createLeadSchema = z.object({
  leadDate: optionalDateStr,
  leadName: z.string().trim().max(180).optional().or(z.literal('')),
  contactName: z.string().trim().min(2, 'Contact name is required').max(150),
  companyName: z.string().trim().max(180).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Valid phone is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  whatsappNumber: z.string().trim().max(30).optional().or(z.literal('')),
  customerType: z.enum(CRM_CUSTOMER_TYPES).optional(),
  address: z.string().trim().max(500).optional().or(z.literal('')),
  area: z.string().trim().max(120).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  buildingName: z.string().trim().max(180).optional().or(z.literal('')),
  requirementType: z.enum(LEAD_REQUIREMENT_TYPES),
  interestedServiceId: optionalUuid,
  elevatorCount: z.number().int().min(1).max(200).default(1),
  estimatedValue: z.number().nonnegative().default(0),
  expectedClosingDate: optionalDateStr,
  sourceId: z.string().uuid().nullable().optional(),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  departmentId: optionalUuid,
  priority: z.enum(CRM_PRIORITIES).default('normal'),
  stage: z.enum(LEAD_STAGES).default('new'),
  nextFollowUpDate: z.string().trim().optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  internalRemarks: z.string().trim().max(2000).optional().or(z.literal('')),
  ignoreDuplicateWarning: z.boolean().optional(),
});
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadSchema = createLeadSchema.partial();
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

export const updateLeadStageSchema = z.object({
  stage: z.enum(LEAD_STAGES),
  lostReasonCategory: z.enum(LOST_REASON_CATEGORIES).nullable().optional(),
  lostReason: z.string().trim().max(500).optional().or(z.literal('')),
  competitorName: z.string().trim().max(150).optional().or(z.literal('')),
});
export type UpdateLeadStageInput = z.infer<typeof updateLeadStageSchema>;

export const assignLeadSchema = z.object({
  assignedEmployeeId: z.string().uuid('Select a sales employee'),
  departmentId: optionalUuid,
  reason: z.string().trim().max(500).optional().or(z.literal('')),
});
export type AssignLeadInput = z.infer<typeof assignLeadSchema>;

export const convertLeadOptionsSchema = z.object({
  existingCustomerId: optionalUuid,
  customerType: z.enum(['builder', 'society', 'commercial', 'hospital', 'industrial', 'individual']).optional(),
  createSite: z.boolean().default(true),
  createOpportunity: z.boolean().default(false),
  opportunityName: z.string().trim().max(200).optional().or(z.literal('')),
  orderConfirmationRef: z.string().trim().max(100).optional().or(z.literal('')),
});
export type ConvertLeadOptionsInput = z.infer<typeof convertLeadOptionsSchema>;

export const createEnquirySchema = z.object({
  enquiryDate: optionalDateStr,
  leadId: optionalUuid,
  customerId: optionalUuid,
  contactPerson: z.string().trim().min(2, 'Contact person is required').max(150),
  contactPhone: z.string().trim().max(30).optional().or(z.literal('')),
  enquiryType: z.enum(ENQUIRY_CATEGORIES),
  interestedServiceId: optionalUuid,
  buildingType: z.enum(CRM_CUSTOMER_TYPES).default('commercial_building'),
  floorsCount: z.number().int().min(1).max(200).default(5),
  elevatorsCount: z.number().int().min(1).max(100).default(1),
  elevatorCapacityKg: z.number().int().min(100).max(20000).nullable().optional(),
  elevatorSpeedMps: z.string().trim().max(32).optional().or(z.literal('')),
  siteLocation: z.string().trim().max(300).optional().or(z.literal('')),
  budget: z.number().nonnegative().default(0),
  expectedRequirementDate: optionalDateStr,
  description: z.string().trim().max(3000).optional().or(z.literal('')),
  assignedEmployeeId: optionalUuid,
  priority: z.enum(CRM_PRIORITIES).default('normal'),
  stage: z.enum(ENQUIRY_STAGES).default('new'),
});
export type CreateEnquiryInput = z.infer<typeof createEnquirySchema>;
export const updateEnquirySchema = createEnquirySchema.partial();
export type UpdateEnquiryInput = z.infer<typeof updateEnquirySchema>;

export const createOpportunitySchema = z.object({
  opportunityName: z.string().trim().min(2, 'Opportunity name is required').max(200),
  leadId: optionalUuid,
  enquiryId: optionalUuid,
  customerId: optionalUuid,
  serviceCategory: z.enum(ENQUIRY_CATEGORIES).default('new_installation'),
  serviceCatalogueId: optionalUuid,
  estimatedValue: z.number().nonnegative(),
  expectedClosingDate: optionalDateStr,
  assignedEmployeeId: optionalUuid,
  probabilityPercent: z.number().int().min(0).max(100).optional(),
  stage: z.enum(PIPELINE_STAGES).default('new_lead'),
  competitorInfo: z.string().trim().max(500).optional().or(z.literal('')),
  orderConfirmationRef: z.string().trim().max(120).optional().or(z.literal('')),
  remarks: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type CreateOpportunityInput = z.infer<typeof createOpportunitySchema>;
export const updateOpportunitySchema = createOpportunitySchema.partial();
export type UpdateOpportunityInput = z.infer<typeof updateOpportunitySchema>;

export const updateOpportunityStageSchema = z.object({
  stage: z.enum(PIPELINE_STAGES),
  lostReasonCategory: z.enum(LOST_REASON_CATEGORIES).nullable().optional(),
  lostReason: z.string().trim().max(500).optional().or(z.literal('')),
  competitorInfo: z.string().trim().max(500).optional().or(z.literal('')),
  orderConfirmationRef: z.string().trim().max(120).optional().or(z.literal('')),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type UpdateOpportunityStageInput = z.infer<typeof updateOpportunityStageSchema>;

export const createFollowUpSchema = z.object({
  leadId: optionalUuid,
  enquiryId: optionalUuid,
  opportunityId: optionalUuid,
  customerId: optionalUuid,
  followUpType: z.enum(FOLLOW_UP_TYPES),
  communicationMethod: z.string().trim().max(40).optional().or(z.literal('')),
  scheduledAt: z.string().trim().min(1, 'Schedule date/time is required'),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  discussionSummary: z.string().trim().max(2000).optional().or(z.literal('')),
  customerResponse: z.string().trim().max(2000).optional().or(z.literal('')),
  outcome: z.string().trim().max(1000).optional().or(z.literal('')),
  nextFollowUpDate: optionalDateStr,
  nextFollowUpTime: z.string().trim().max(16).optional().or(z.literal('')),
  status: z.enum(FOLLOW_UP_STATUSES).default('scheduled'),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export const updateFollowUpSchema = createFollowUpSchema.partial();
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;

export const createCrmSiteVisitSchema = z.object({
  leadId: optionalUuid,
  enquiryId: optionalUuid,
  opportunityId: optionalUuid,
  customerId: optionalUuid,
  siteId: optionalUuid,
  visitDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  visitTime: z.string().trim().max(16).optional().or(z.literal('')),
  assignedEmployeeId: optionalUuid,
  supportingEmployeeId: optionalUuid,
  purpose: z.enum(SITE_VISIT_PURPOSES).default('technical_inspection'),
  status: z.enum(SITE_VISIT_STATUSES).default('scheduled'),
  buildingInfo: z.string().trim().max(1000).optional().or(z.literal('')),
  elevatorInfo: z.string().trim().max(1000).optional().or(z.literal('')),
  customerRequirements: z.string().trim().max(2000).optional().or(z.literal('')),
  existingCondition: z.string().trim().max(1000).optional().or(z.literal('')),
  technicalObservations: z.string().trim().max(2000).optional().or(z.literal('')),
  requiredWork: z.string().trim().max(2000).optional().or(z.literal('')),
  estimatedMaterial: z.string().trim().max(1000).optional().or(z.literal('')),
  recommendation: z.string().trim().max(1000).optional().or(z.literal('')),
  nextAction: z.string().trim().max(500).optional().or(z.literal('')),
  photoMediaIds: z.array(z.string().uuid()).max(10).default([]),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateCrmSiteVisitInput = z.infer<typeof createCrmSiteVisitSchema>;
export const updateCrmSiteVisitSchema = createCrmSiteVisitSchema.partial();
export type UpdateCrmSiteVisitInput = z.infer<typeof updateCrmSiteVisitSchema>;

export const createCrmCommunicationSchema = z.object({
  leadId: optionalUuid,
  enquiryId: optionalUuid,
  opportunityId: optionalUuid,
  customerId: optionalUuid,
  followUpId: optionalUuid,
  communicationType: z.enum(COMMUNICATION_TYPES),
  communicationAt: z.string().trim().optional(),
  summary: z.string().trim().min(2, 'Summary is required').max(2000),
  outcome: z.string().trim().max(1000).optional().or(z.literal('')),
  nextAction: z.string().trim().max(500).optional().or(z.literal('')),
  attachmentMediaId: optionalUuid,
  isInternal: z.boolean().default(false),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateCrmCommunicationInput = z.infer<typeof createCrmCommunicationSchema>;

export const createServiceCatalogueSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(2).max(150),
  category: z.enum(ENQUIRY_CATEGORIES),
  description: z.string().trim().max(1000).optional().or(z.literal('')),
  defaultPriceReference: z.number().nonnegative().nullable().optional(),
  isActive: z.boolean().default(true),
});
export type CreateServiceCatalogueInput = z.infer<typeof createServiceCatalogueSchema>;

export const createAmcOpportunitySchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: optionalUuid,
  elevatorId: optionalUuid,
  existingContractId: optionalUuid,
  existingProvider: z.string().trim().max(150).optional().or(z.literal('')),
  currentExpiryDate: optionalDateStr,
  proposedAmcType: z.enum(['comprehensive', 'non_comprehensive', 'semi_comprehensive']).default('comprehensive'),
  elevatorsCount: z.number().int().min(1).max(200).default(1),
  expectedAmount: z.number().nonnegative(),
  assignedEmployeeId: optionalUuid,
  nextFollowUpDate: optionalDateStr,
  status: z.enum(AMC_OPPORTUNITY_STATUSES).default('upcoming_expiry'),
  lostReason: z.string().trim().max(500).optional().or(z.literal('')),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateAmcOpportunityInput = z.infer<typeof createAmcOpportunitySchema>;
export const updateAmcOpportunitySchema = createAmcOpportunitySchema.partial();
export type UpdateAmcOpportunityInput = z.infer<typeof updateAmcOpportunitySchema>;

export const createCrmTaskLinkSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(2000).optional().or(z.literal('')),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format'),
  assignedEmployeeId: optionalUuid,
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  taskType: z.enum(['sales_followup', 'customer_followup', 'site_survey', 'technical_inspection', 'amc_service']).default('sales_followup'),
  leadId: optionalUuid,
  enquiryId: optionalUuid,
  opportunityId: optionalUuid,
  customerId: optionalUuid,
  siteId: optionalUuid,
  followUpId: optionalUuid,
  crmSiteVisitId: optionalUuid,
  amcOpportunityId: optionalUuid,
});
export type CreateCrmTaskLinkInput = z.infer<typeof createCrmTaskLinkSchema>;

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  stage: z.enum(['all', ...LEAD_STAGES]).default('all'),
  requirementType: z.enum(['all', ...LEAD_REQUIREMENT_TYPES]).default('all'),
  customerType: z.enum(['all', ...CRM_CUSTOMER_TYPES]).default('all'),
  priority: z.enum(['all', ...CRM_PRIORITIES]).default('all'),
  sourceId: z.string().uuid().optional(),
  assignedEmployeeId: z.string().uuid().optional(),
  leadFrom: optionalDateStr,
  leadTo: optionalDateStr,
  closingFrom: optionalDateStr,
  closingTo: optionalDateStr,
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const crmDashboardQuerySchema = z.object({
  preset: z.enum(CRM_DASHBOARD_PRESETS).default('month'),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
  employeeId: optionalUuid,
  departmentId: optionalUuid,
  sourceId: optionalUuid,
  stage: z.enum(['all', ...LEAD_STAGES]).default('all'),
  customerType: z.enum(['all', ...CRM_CUSTOMER_TYPES]).default('all'),
});
export type CrmDashboardQuery = z.infer<typeof crmDashboardQuerySchema>;

export const crmReportQuerySchema = z.object({
  reportType: z
    .enum([
      'lead_register',
      'lead_source',
      'lead_conversion',
      'lost_leads',
      'sales_pipeline',
      'won_opportunities',
      'lost_opportunities',
      'employee_performance',
      'enquiry_register',
      'enquiry_conversion',
      'daily_followups',
      'overdue_followups',
      'customer_master',
      'amc_opportunities',
      'upcoming_amc_renewals',
    ])
    .default('lead_register'),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
  employeeId: optionalUuid,
  sourceId: optionalUuid,
});
export type CrmReportQuery = z.infer<typeof crmReportQuerySchema>;

export const crmSettingsSchema = z.object({
  checkDuplicatePhone: z.boolean().default(true),
  checkDuplicateEmail: z.boolean().default(true),
  checkDuplicateCompany: z.boolean().default(false),
  autoAlertOverdueFollowUps: z.boolean().default(true),
});
export type CrmSettingsInput = z.infer<typeof crmSettingsSchema>;
