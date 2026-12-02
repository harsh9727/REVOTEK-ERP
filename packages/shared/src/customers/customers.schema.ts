import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const CUSTOMER_TYPES = ['builder', 'society', 'commercial', 'hospital', 'industrial', 'individual'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const CUSTOMER_STATUSES = ['potential', 'active', 'inactive', 'on_hold', 'blacklisted'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

export const ELEVATOR_TYPES = ['passenger', 'goods', 'hospital', 'capsule', 'dumbwaiter'] as const;
export type ElevatorType = (typeof ELEVATOR_TYPES)[number];

export const ELEVATOR_DRIVE_TYPES = ['traction', 'mrl', 'hydraulic'] as const;
export type ElevatorDriveType = (typeof ELEVATOR_DRIVE_TYPES)[number];

export const ELEVATOR_STATUSES = [
  'operational',
  'under_maintenance',
  'breakdown',
  'modernizing',
  'decommissioned',
] as const;
export type ElevatorStatus = (typeof ELEVATOR_STATUSES)[number];

export const createCustomerSchema = z.object({
  companyName: z.string().trim().min(2, 'Customer/company name is required').max(180),
  customerType: z.enum(CUSTOMER_TYPES),
  customerStatus: z.enum(CUSTOMER_STATUSES).optional(),
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  pan: z.string().trim().max(16).optional().or(z.literal('')),
  primaryPhone: z.string().trim().min(7, 'Valid phone is required').max(30),
  alternatePhone: z.string().trim().max(30).optional().or(z.literal('')),
  whatsappNumber: z.string().trim().max(30).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  billingAddress: z.string().trim().max(500).optional().or(z.literal('')),
  communicationAddress: z.string().trim().max(500).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  accountManagerEmployeeId: z.string().uuid().nullable().optional(),
  customerSource: z.string().trim().max(120).optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const createCustomerContactSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: z.string().uuid().nullable().optional(),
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
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateSiteInput = z.infer<typeof createSiteSchema>;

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
  installationDate: z.string().trim().optional().or(z.literal('')),
  warrantyExpiryDate: z.string().trim().optional().or(z.literal('')),
  currentCondition: z.string().trim().max(150).optional().or(z.literal('')),
  existingMaintenanceProvider: z.string().trim().max(150).optional().or(z.literal('')),
  status: z.enum(ELEVATOR_STATUSES),
});
export type CreateElevatorInput = z.infer<typeof createElevatorSchema>;

export const createServiceHistorySchema = z.object({
  elevatorId: z.string().uuid('Select an elevator'),
  serviceDate: z.string().trim().min(1, 'Service date is required'),
  serviceType: z.string().trim().min(2, 'Service type is required').max(80),
  technicianEmployeeId: z.string().uuid().nullable().optional(),
  summary: z.string().trim().min(3, 'Work summary is required').max(2000),
  partsReplaced: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type CreateServiceHistoryInput = z.infer<typeof createServiceHistorySchema>;

export const updateCustomerSchema = createCustomerSchema.partial();
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const updateCustomerContactSchema = createCustomerContactSchema.partial();
export type UpdateCustomerContactInput = z.infer<typeof updateCustomerContactSchema>;

export const updateSiteSchema = createSiteSchema.partial();
export type UpdateSiteInput = z.infer<typeof updateSiteSchema>;

export const updateElevatorSchema = createElevatorSchema.partial();
export type UpdateElevatorInput = z.infer<typeof updateElevatorSchema>;

export const updateServiceHistorySchema = createServiceHistorySchema.partial();
export type UpdateServiceHistoryInput = z.infer<typeof updateServiceHistorySchema>;

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  customerType: z.enum(['all', ...CUSTOMER_TYPES]).default('all'),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
  city: z.string().trim().max(80).optional(),
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

export interface CustomerItem {
  id: string;
  customerCode: string;
  companyName: string;
  customerType: CustomerType;
  customerStatus?: CustomerStatus;
  gstin: string | null;
  pan?: string | null;
  primaryPhone: string;
  alternatePhone?: string | null;
  whatsappNumber?: string | null;
  email: string | null;
  billingAddress?: string | null;
  communicationAddress?: string | null;
  city: string | null;
  state: string | null;
  postalCode?: string | null;
  accountManagerEmployeeId?: string | null;
  accountManagerName?: string | null;
  customerSource?: string | null;
  notes?: string | null;
  isActive: boolean;
  sitesCount: number;
  elevatorsCount: number;
  createdAt: string;
}

export interface CustomerContactItem {
  id: string;
  customerId: string;
  customerName: string;
  siteId?: string | null;
  siteName?: string | null;
  fullName: string;
  designation: string | null;
  department?: string | null;
  phone: string;
  alternatePhone?: string | null;
  whatsappNumber?: string | null;
  email: string | null;
  preferredMethod?: string | null;
  isPrimary: boolean;
  isActive?: boolean;
  remarks?: string | null;
}

export interface SiteItem {
  id: string;
  siteCode: string;
  customerId: string;
  customerName: string;
  siteName: string;
  buildingName?: string | null;
  buildingType?: string | null;
  address: string;
  area?: string | null;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  floorsCount: number;
  buildingsCount?: number;
  contactPerson?: string | null;
  contactPhone?: string | null;
  remarks?: string | null;
  isActive: boolean;
  elevatorsCount: number;
}

export interface ElevatorItem {
  id: string;
  elevatorCode: string;
  siteId: string;
  siteName: string;
  customerName: string;
  elevatorName: string;
  serialNumber: string | null;
  brand?: string | null;
  makeModel: string;
  elevatorType: ElevatorType;
  driveType: ElevatorDriveType;
  capacityKg: number;
  stopsCount: number;
  speedMps?: string | null;
  installationDate: string | null;
  warrantyExpiryDate: string | null;
  currentCondition?: string | null;
  existingMaintenanceProvider?: string | null;
  amcStatus?: string | null;
  status: ElevatorStatus;
}

export interface Customer360Profile {
  customer: CustomerItem;
  contacts: CustomerContactItem[];
  sites: SiteItem[];
  elevators: ElevatorItem[];
  enquiries: Array<{
    id: string;
    enquiryNumber: string;
    enquiryType: string;
    stage: string;
    budget: string;
    enquiryDate: string;
  }>;
  opportunities: Array<{
    id: string;
    opportunityNumber: string;
    opportunityName: string;
    stage: string;
    estimatedValue: string;
    expectedClosingDate: string | null;
  }>;
  quotations: Array<{
    id: string;
    documentNumber: string;
    subject: string;
    issueDate: string;
    totalAmount: string;
    status: string;
  }>;
  orders: Array<{
    id: string;
    documentNumber: string;
    documentType: string;
    subject: string;
    issueDate: string;
    totalAmount: string;
    status: string;
  }>;
  amcContracts: Array<{
    id: string;
    contractNumber: string;
    planType: string;
    startDate: string;
    endDate: string;
    contractValue: string;
    status: string;
  }>;
  serviceHistory: ElevatorServiceHistoryItem[];
  complaints: Array<{
    id: string;
    complaintNumber: string;
    complaintTitle: string;
    severity: string;
    status: string;
    reportedAt: string;
  }>;
  tasks: Array<{
    id: string;
    taskNumber: string;
    title: string;
    status: string;
    dueDate: string;
  }>;
  payments: Array<{
    id: string;
    receiptNumber: string;
    amount: string;
    paymentDate: string;
    paymentMethod: string;
  }>;
  followUps: Array<{
    id: string;
    followUpType: string;
    scheduledAt: string;
    status: string;
    outcome: string | null;
  }>;
  communications: Array<{
    id: string;
    communicationType: string;
    communicationAt: string;
    summary: string;
    authorName: string | null;
  }>;
  activityTimeline: Array<{
    id: string;
    action: string;
    actorName: string | null;
    remarks: string | null;
    createdAt: string;
  }>;
}

export interface ElevatorServiceHistoryItem {
  id: string;
  elevatorId: string;
  elevatorCode: string;
  elevatorName: string;
  siteName: string;
  serviceDate: string;
  serviceType: string;
  technicianName: string | null;
  summary: string;
  partsReplaced: string | null;
}
