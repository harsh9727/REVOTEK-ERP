import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const LEAD_REQUIREMENT_TYPES = [
  'new_installation',
  'amc',
  'modernization',
  'repair',
  'other',
] as const;
export type LeadRequirementType = (typeof LEAD_REQUIREMENT_TYPES)[number];

export const LEAD_STAGES = [
  'new',
  'contacted',
  'site_visit',
  'proposal_sent',
  'negotiation',
  'won',
  'lost',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const FOLLOW_UP_TYPES = ['call', 'email', 'site_visit', 'meeting', 'whatsapp'] as const;
export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];

export const FOLLOW_UP_STATUSES = ['scheduled', 'completed', 'missed'] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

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

export const createLeadSchema = z.object({
  contactName: z.string().trim().min(2, 'Contact name is required').max(150),
  companyName: z.string().trim().max(180).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  phone: z.string().trim().min(7, 'Valid phone is required').max(30),
  city: z.string().trim().max(80).optional().or(z.literal('')),
  buildingName: z.string().trim().max(180).optional().or(z.literal('')),
  requirementType: z.enum(LEAD_REQUIREMENT_TYPES),
  elevatorCount: z.number().int().min(1).max(200),
  estimatedValue: z.number().nonnegative(),
  sourceId: z.string().uuid().nullable().optional(),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  stage: z.enum(LEAD_STAGES),
  nextFollowUpDate: z.string().trim().optional().or(z.literal('')),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
});
export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadStageSchema = z.object({
  stage: z.enum(LEAD_STAGES),
  lostReason: z.string().trim().max(500).optional().or(z.literal('')),
});
export type UpdateLeadStageInput = z.infer<typeof updateLeadStageSchema>;

export const createFollowUpSchema = z.object({
  leadId: z.string().uuid('Select a lead'),
  followUpType: z.enum(FOLLOW_UP_TYPES),
  scheduledAt: z.string().trim().min(1, 'Schedule date/time is required'),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  outcome: z.string().trim().max(1000).optional().or(z.literal('')),
  status: z.enum(FOLLOW_UP_STATUSES),
});
export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;

export const updateLeadSourceSchema = createLeadSourceSchema.partial();
export type UpdateLeadSourceInput = z.infer<typeof updateLeadSourceSchema>;

export const updateLeadSchema = createLeadSchema.partial();
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

export const updateFollowUpSchema = createFollowUpSchema.partial();
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;

export const listLeadsQuerySchema = paginationQuerySchema.extend({
  stage: z.enum(['all', ...LEAD_STAGES]).default('all'),
  requirementType: z.enum(['all', ...LEAD_REQUIREMENT_TYPES]).default('all'),
  sourceId: z.string().uuid().optional(),
  assignedEmployeeId: z.string().uuid().optional(),
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export interface LeadSourceItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  leadCount: number;
}

export interface LeadItem {
  id: string;
  leadNumber: string;
  contactName: string;
  companyName: string | null;
  email: string | null;
  phone: string;
  city: string | null;
  buildingName: string | null;
  requirementType: LeadRequirementType;
  elevatorCount: number;
  estimatedValue: string;
  sourceId: string | null;
  sourceName: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  stage: LeadStage;
  lostReason: string | null;
  nextFollowUpDate: string | null;
  convertedCustomerId: string | null;
  createdAt: string;
}

export interface FollowUpItem {
  id: string;
  leadId: string;
  leadNumber: string;
  contactName: string;
  followUpType: FollowUpType;
  scheduledAt: string;
  completedAt: string | null;
  outcome: string | null;
  status: FollowUpStatus;
  assignedEmployeeName: string | null;
}
