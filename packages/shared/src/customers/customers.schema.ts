import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const CUSTOMER_TYPES = ['builder', 'society', 'commercial', 'hospital', 'industrial', 'individual'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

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
  gstin: z.string().trim().max(24).optional().or(z.literal('')),
  primaryPhone: z.string().trim().min(7, 'Valid phone is required').max(30),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  billingAddress: z.string().trim().max(500).optional().or(z.literal('')),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  isActive: z.boolean(),
});
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const createCustomerContactSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  fullName: z.string().trim().min(2, 'Contact name is required').max(150),
  designation: z.string().trim().max(100).optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Phone is required').max(30),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  isPrimary: z.boolean(),
});
export type CreateCustomerContactInput = z.infer<typeof createCustomerContactSchema>;

export const createSiteSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteName: z.string().trim().min(2, 'Site / Building name is required').max(180),
  address: z.string().trim().min(3, 'Address is required').max(500),
  city: z.string().trim().min(2, 'City is required').max(80),
  state: z.string().trim().max(80).optional().or(z.literal('')),
  postalCode: z.string().trim().max(20).optional().or(z.literal('')),
  floorsCount: z.number().int().min(1).max(200),
  isActive: z.boolean(),
});
export type CreateSiteInput = z.infer<typeof createSiteSchema>;

export const createElevatorSchema = z.object({
  siteId: z.string().uuid('Select a site'),
  elevatorName: z.string().trim().min(2, 'Lift label is required').max(120),
  serialNumber: z.string().trim().max(100).optional().or(z.literal('')),
  makeModel: z.string().trim().min(2, 'Make / model is required').max(150),
  elevatorType: z.enum(ELEVATOR_TYPES),
  driveType: z.enum(ELEVATOR_DRIVE_TYPES),
  capacityKg: z.number().int().min(100).max(20000),
  stopsCount: z.number().int().min(2).max(200),
  installationDate: z.string().trim().optional().or(z.literal('')),
  warrantyExpiryDate: z.string().trim().optional().or(z.literal('')),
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
  gstin: string | null;
  primaryPhone: string;
  email: string | null;
  city: string | null;
  state: string | null;
  isActive: boolean;
  sitesCount: number;
  elevatorsCount: number;
  createdAt: string;
}

export interface CustomerContactItem {
  id: string;
  customerId: string;
  customerName: string;
  fullName: string;
  designation: string | null;
  phone: string;
  email: string | null;
  isPrimary: boolean;
}

export interface SiteItem {
  id: string;
  siteCode: string;
  customerId: string;
  customerName: string;
  siteName: string;
  address: string;
  city: string;
  floorsCount: number;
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
  makeModel: string;
  elevatorType: ElevatorType;
  driveType: ElevatorDriveType;
  capacityKg: number;
  stopsCount: number;
  installationDate: string | null;
  warrantyExpiryDate: string | null;
  status: ElevatorStatus;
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
