import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';
import {
  CUSTOMER_ADDRESS_TYPES,
  CUSTOMER_DASHBOARD_PRESETS,
  CUSTOMER_DOCUMENT_CATEGORIES,
  CUSTOMER_DOCUMENT_STATUSES,
  CUSTOMER_REPORT_TYPES,
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  ELEVATOR_DRIVE_TYPES,
  ELEVATOR_STATUSES,
  ELEVATOR_TYPES,
} from './customers.enums.js';

const optionalDateStr = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format')
  .optional()
  .or(z.literal(''));

const optionalUuid = z.string().uuid().nullable().optional().or(z.literal(''));

export const createCustomerSchema = z.object({
  companyName: z.string().trim().min(2, 'Customer/company name is required').max(180),
  customerType: z.enum(CUSTOMER_TYPES),
  customerCategory: z.string().trim().max(120).optional().or(z.literal('')),
  customerStatus: z.enum(CUSTOMER_STATUSES).optional(),
  registrationDate: optionalDateStr,
  contactPersonName: z.string().trim().max(150).optional().or(z.literal('')),
  contactDesignation: z.string().trim().max(100).optional().or(z.literal('')),
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  pan: z.string().trim().max(16).optional().or(z.literal('')),
  businessRegDetails: z.string().trim().max(200).optional().or(z.literal('')),
  taxCategory: z.string().trim().max(64).optional().or(z.literal('')),
  primaryPhone: z.string().trim().min(7, 'Valid phone is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  whatsappNumber: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  alternateEmail: z.string().trim().email('Enter a valid alternate email').optional().or(z.literal('')),
  preferredMethod: z.enum(['phone', 'whatsapp', 'email']).optional(),
  billingAddress: z.string().trim().max(500).optional().or(z.literal('')),
  communicationAddress: z.string().trim().max(500).optional().or(z.literal('')),
  sameAsBillingAddress: z.boolean().optional(),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  country: z.string().trim().max(80).optional().or(z.literal('')),
  accountManagerEmployeeId: optionalUuid,
  customerSource: z.string().trim().max(120).optional().or(z.literal('')),
  profilePhotoMediaId: optionalUuid,
  companyLogoMediaId: optionalUuid,
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  isActive: z.boolean(),
  ignoreDuplicateWarning: z.boolean().optional(),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = createCustomerSchema.partial();
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const changeCustomerStatusSchema = z
  .object({
    status: z.enum(CUSTOMER_STATUSES),
    reason: z.string().trim().max(500).optional().or(z.literal('')),
  })
  .superRefine((data, ctx) => {
    if (
      (data.status === 'inactive' || data.status === 'on_hold' || data.status === 'blacklisted') &&
      (!data.reason || data.reason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A reason is required when marking a customer inactive, on hold, or blacklisted.',
      });
    }
  });
export type ChangeCustomerStatusInput = z.infer<typeof changeCustomerStatusSchema>;

export const archiveCustomerSchema = z.object({
  reason: z.string().trim().min(3, 'Provide a brief reason for archiving').max(500),
});
export type ArchiveCustomerInput = z.infer<typeof archiveCustomerSchema>;

export const createCustomerAddressSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  addressType: z.enum(CUSTOMER_ADDRESS_TYPES),
  addressLine1: z.string().trim().min(2, 'Address line 1 is required').max(250),
  addressLine2: z.string().trim().max(250).optional().or(z.literal('')),
  area: z.string().trim().max(120).optional().or(z.literal('')),
  city: z.string().trim().min(2, 'City is required').max(80),
  district: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  country: z.string().trim().max(80).default('India'),
  isPrimary: z.boolean().default(false),
});
export type CreateCustomerAddressInput = z.infer<typeof createCustomerAddressSchema>;

export const createCustomerContactSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: optionalUuid,
  fullName: z.string().trim().min(2, 'Contact name is required').max(150),
  designation: z.string().trim().max(100).optional().or(z.literal('')),
  department: z.string().trim().max(100).optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Phone is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  whatsappNumber: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  preferredMethod: z.enum(['phone', 'whatsapp', 'email']).optional(),
  isPrimary: z.boolean(),
  isActive: z.boolean().optional(),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateCustomerContactInput = z.infer<typeof createCustomerContactSchema>;
export const updateCustomerContactSchema = createCustomerContactSchema.partial();
export type UpdateCustomerContactInput = z.infer<typeof updateCustomerContactSchema>;

export const createSiteSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteName: z.string().trim().min(2, 'Site / Building name is required').max(180),
  buildingName: z.string().trim().max(180).optional().or(z.literal('')),
  buildingType: z.string().trim().max(80).optional().or(z.literal('')),
  address: z.string().trim().min(3, 'Address is required').max(500),
  area: z.string().trim().max(120).optional().or(z.literal('')),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  floorsCount: z.number().int().min(1).max(200),
  buildingsCount: z.number().int().min(1).max(50).optional(),
  contactPerson: z.string().trim().max(150).optional().or(z.literal('')),
  contactPhone: z.string().trim().max(30).optional().or(z.literal('')),
  siteManagerEmployeeId: optionalUuid,
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  photoMediaIds: z.array(z.string().uuid()).max(20).optional(),
  documentMediaIds: z.array(z.string().uuid()).max(20).optional(),
  isActive: z.boolean(),
});
export type CreateSiteInput = z.infer<typeof createSiteSchema>;
export const updateSiteSchema = createSiteSchema.partial();
export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;

export const createElevatorSchema = z.object({
  siteId: z.string().uuid('Select a site'),
  elevatorName: z.string().trim().min(2, 'Lift label is required').max(120),
  serialNumber: z.string().trim().max(100).optional().or(z.literal('')),
  brand: z.string().trim().max(100).optional().or(z.literal('')),
  makeModel: z.string().trim().min(2, 'Make / model is required').max(150),
  elevatorType: z.enum(ELEVATOR_TYPES),
  driveType: z.enum(ELEVATOR_DRIVE_TYPES),
  capacityKg: z.number().int().min(100).max(20000),
  stopsCount: z.number().int().min(2).max(200),
  speedMps: z.string().trim().max(32).optional().or(z.literal('')),
  controllerDetails: z.string().trim().max(180).optional().or(z.literal('')),
  installationDate: optionalDateStr,
  warrantyStartDate: optionalDateStr,
  warrantyExpiryDate: optionalDateStr,
  currentCondition: z.string().trim().max(150).optional().or(z.literal('')),
  existingMaintenanceProvider: z.string().trim().max(150).optional().or(z.literal('')),
  technicalRemarks: z.string().trim().max(1000).optional().or(z.literal('')),
  status: z.enum(ELEVATOR_STATUSES),
});
export type CreateElevatorInput = z.infer<typeof createElevatorSchema>;
export const updateElevatorSchema = createElevatorSchema.partial();
export type UpdateElevatorInput = z.infer<typeof updateElevatorSchema>;

export const createServiceHistorySchema = z.object({
  elevatorId: z.string().uuid('Select an elevator'),
  serviceDate: z.string().trim().min(1, 'Service date is required'),
  serviceType: z.string().trim().min(2, 'Service type is required').max(80),
  technicianEmployeeId: optionalUuid,
  summary: z.string().trim().min(3, 'Work summary is required').max(2000),
  partsReplaced: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateServiceHistoryInput = z.infer<typeof createServiceHistorySchema>;
export const updateServiceHistorySchema = createServiceHistorySchema.partial();
export type UpdateServiceHistoryInput = z.infer<typeof updateServiceHistorySchema>;

export const createCustomerDocumentSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: optionalUuid,
  elevatorId: optionalUuid,
  mediaAssetId: z.string().uuid('Upload a file first'),
  category: z.enum(CUSTOMER_DOCUMENT_CATEGORIES),
  documentName: z.string().trim().min(2, 'Document name is required').max(180),
  expiryDate: optionalDateStr,
  status: z.enum(CUSTOMER_DOCUMENT_STATUSES).default('active'),
  isConfidential: z.boolean().default(false),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CreateCustomerDocumentInput = z.infer<typeof createCustomerDocumentSchema>;

export const customerBulkOperationSchema = z.object({
  customerIds: z.array(z.string().uuid()).min(1, 'Select at least one customer').max(100),
  action: z.enum(['archive', 'restore', 'update_status', 'assign_manager']),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  accountManagerEmployeeId: optionalUuid,
  reason: z.string().trim().max(500).optional().or(z.literal('')),
});
export type CustomerBulkOperationInput = z.infer<typeof customerBulkOperationSchema>;

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  customerType: z.enum(['all', ...CUSTOMER_TYPES]).default('all'),
  customerStatus: z.enum(['all', ...CUSTOMER_STATUSES]).default('all'),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
  isArchived: z.enum(['all', 'true', 'false']).default('false'),
  amcStatus: z.enum(['all', 'with_amc', 'without_amc', 'expiring']).default('all'),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  postalCode: z.string().trim().max(20).optional(),
  accountManagerEmployeeId: z.string().uuid().optional(),
  customerSource: z.string().trim().max(120).optional(),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export const listCustomerSubResourceQuerySchema = paginationQuerySchema.extend({
  customerId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  elevatorId: z.string().uuid().optional(),
  category: z.string().trim().max(64).optional(),
  status: z.string().trim().max(48).optional(),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
  isArchived: z.enum(['all', 'true', 'false']).default('false'),
  city: z.string().trim().max(80).optional(),
});
export type ListCustomerSubResourceQuery = z.infer<typeof listCustomerSubResourceQuerySchema>;

export const customerDashboardQuerySchema = z.object({
  preset: z.enum(CUSTOMER_DASHBOARD_PRESETS).default('month'),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
  customerType: z.enum(['all', ...CUSTOMER_TYPES]).default('all'),
  customerStatus: z.enum(['all', ...CUSTOMER_STATUSES]).default('all'),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(80).optional(),
  amcStatus: z.enum(['all', 'with_amc', 'without_amc', 'expiring']).default('all'),
  accountManagerEmployeeId: optionalUuid,
});
export type CustomerDashboardQuery = z.infer<typeof customerDashboardQuerySchema>;

export const customerReportQuerySchema = z.object({
  reportType: z.enum(CUSTOMER_REPORT_TYPES).default('customer_master'),
  fromDate: optionalDateStr,
  toDate: optionalDateStr,
  customerId: optionalUuid,
  siteId: optionalUuid,
  customerType: z.enum(['all', ...CUSTOMER_TYPES]).default('all'),
  city: z.string().trim().max(80).optional(),
});
export type CustomerReportQuery = z.infer<typeof customerReportQuerySchema>;

export const customerSettingsSchema = z.object({
  checkDuplicatePhone: z.boolean().default(true),
  checkDuplicateGstin: z.boolean().default(true),
  checkDuplicateCompany: z.boolean().default(false),
  autoAlertAmcExpiryDays: z.number().int().min(7).max(90).default(30),
  customCustomerTypes: z.array(z.string().trim().min(2).max(80)).default([]),
});
export type CustomerSettingsInput = z.infer<typeof customerSettingsSchema>;
