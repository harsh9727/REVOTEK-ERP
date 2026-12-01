import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const AMC_PLAN_TYPES = [
  'comprehensive',
  'non_comprehensive',
  'semi_comprehensive',
] as const;
export type AmcPlanType = (typeof AMC_PLAN_TYPES)[number];

export const AMC_BILLING_FREQUENCIES = [
  'monthly',
  'quarterly',
  'half_yearly',
  'annual',
] as const;
export type AmcBillingFrequency = (typeof AMC_BILLING_FREQUENCIES)[number];

export const AMC_VISIT_FREQUENCIES = ['monthly', 'bi_monthly', 'quarterly'] as const;
export type AmcVisitFrequency = (typeof AMC_VISIT_FREQUENCIES)[number];

export const AMC_STATUSES = ['draft', 'active', 'expired', 'renewed', 'cancelled'] as const;
export type AmcStatus = (typeof AMC_STATUSES)[number];

export const AMC_VISIT_STATUSES = ['scheduled', 'completed', 'missed', 'rescheduled'] as const;
export type AmcVisitStatus = (typeof AMC_VISIT_STATUSES)[number];

export const createAmcContractSchema = z.object({
  customerId: z.string().uuid('Select a customer'),
  siteId: z.string().uuid('Select a site'),
  planType: z.enum(AMC_PLAN_TYPES),
  billingFrequency: z.enum(AMC_BILLING_FREQUENCIES),
  visitFrequency: z.enum(AMC_VISIT_FREQUENCIES),
  startDate: z.string().trim().min(1, 'Start date is required'),
  endDate: z.string().trim().min(1, 'End date is required'),
  contractValue: z.number().nonnegative(),
  elevatorIds: z.array(z.string().uuid()).min(1, 'Select at least one elevator'),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type CreateAmcContractInput = z.infer<typeof createAmcContractSchema>;

export const updateAmcContractSchema = z.object({
  billingFrequency: z.enum(AMC_BILLING_FREQUENCIES).optional(),
  visitFrequency: z.enum(AMC_VISIT_FREQUENCIES).optional(),
  endDate: z.string().trim().min(1).optional(),
  contractValue: z.number().nonnegative().optional(),
  status: z.enum(AMC_STATUSES).optional(),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type UpdateAmcContractInput = z.infer<typeof updateAmcContractSchema>;

export const renewAmcContractSchema = z.object({
  startDate: z.string().trim().min(1, 'Start date is required'),
  endDate: z.string().trim().min(1, 'End date is required'),
  contractValue: z.number().nonnegative(),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type RenewAmcContractInput = z.infer<typeof renewAmcContractSchema>;

export const updateAmcVisitSchema = z.object({
  status: z.enum(AMC_VISIT_STATUSES),
  completedDate: z.string().trim().optional().or(z.literal('')),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
});
export type UpdateAmcVisitInput = z.infer<typeof updateAmcVisitSchema>;

export const listAmcContractsQuerySchema = paginationQuerySchema.extend({
  filter: z.enum(['all', 'active', 'expiring', 'expired']).default('all'),
  planType: z.enum(['all', ...AMC_PLAN_TYPES]).default('all'),
  billingFrequency: z.enum(['all', ...AMC_BILLING_FREQUENCIES]).default('all'),
});
export type ListAmcContractsQuery = z.infer<typeof listAmcContractsQuerySchema>;

export interface AmcContractItem {
  id: string;
  contractNumber: string;
  customerId: string;
  customerName: string;
  siteId: string;
  siteName: string;
  planType: AmcPlanType;
  billingFrequency: AmcBillingFrequency;
  visitFrequency: AmcVisitFrequency;
  startDate: string;
  endDate: string;
  contractValue: string;
  status: AmcStatus;
  elevatorCount: number;
  daysRemaining: number;
  createdAt: string;
}

export interface AmcVisitItem {
  id: string;
  amcContractId: string;
  contractNumber: string;
  siteName: string;
  elevatorId: string | null;
  elevatorCode: string | null;
  scheduledDate: string;
  completedDate: string | null;
  assignedEmployeeName: string | null;
  status: AmcVisitStatus;
  remarks: string | null;
}
