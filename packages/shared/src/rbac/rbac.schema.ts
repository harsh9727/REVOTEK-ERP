import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const USER_STATUSES = ['active', 'inactive', 'locked', 'suspended', 'invited'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const createUserInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9._-]+$/, 'Username can only contain lowercase letters, numbers, dots, underscores, or hyphens')
    .optional()
    .or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[a-z]/, 'Password must include a lowercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
  status: z.enum(USER_STATUSES),
  mustChangePassword: z.boolean(),
  roleIds: z.array(z.string().uuid()).min(1, 'Assign at least one role'),
  employeeId: z.string().uuid().nullable().optional(),
  sendInvitation: z.boolean().optional().default(false),
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const updateUserInputSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(64)
    .regex(/^[a-z0-9._-]+$/)
    .nullable()
    .optional()
    .or(z.literal('')),
  phone: z.string().trim().max(30).nullable().optional(),
  status: z.enum(USER_STATUSES).optional(),
  mustChangePassword: z.boolean().optional(),
  roleIds: z.array(z.string().uuid()).min(1, 'At least one role is required').optional(),
  employeeId: z.string().uuid().nullable().optional(),
  suspendedReason: z.string().trim().max(400).nullable().optional(),
  lockedReason: z.string().trim().max(255).nullable().optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserInputSchema>;

export const adminResetPasswordSchema = z.object({
  newPassword: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include an uppercase letter')
    .regex(/[a-z]/, 'Password must include a lowercase letter')
    .regex(/[0-9]/, 'Password must include a number'),
  mustChangePassword: z.boolean(),
});

export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;

export const suspendUserInputSchema = z.object({
  reason: z.string().trim().min(3, 'Provide a reason for suspension').max(400),
});
export type SuspendUserInput = z.infer<typeof suspendUserInputSchema>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...USER_STATUSES]).default('all'),
  roleId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  includeArchived: z.coerce.boolean().optional().default(false),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const createRoleInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'Role code must be lowercase letters, numbers, or underscores'),
  name: z.string().trim().min(2, 'Role name is required').max(100),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  hierarchyLevel: z.number().int().min(1).max(99).optional().default(10),
  permissionIds: z.array(z.string().uuid()),
});

export type CreateRoleInput = z.infer<typeof createRoleInputSchema>;

export const updateRoleInputSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  hierarchyLevel: z.number().int().min(1).max(100).optional(),
  permissionIds: z.array(z.string().uuid()).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleInputSchema>;

export const duplicateRoleInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9_]+$/, 'Role code must be lowercase letters, numbers, or underscores'),
  name: z.string().trim().min(2, 'Role name is required').max(100),
  description: z.string().trim().max(500).optional().or(z.literal('')),
});

export type DuplicateRoleInput = z.infer<typeof duplicateRoleInputSchema>;

export interface UserListItem {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  phone: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  createdByName?: string | null;
  employeeId?: string | null;
  employeeCode?: string | null;
  departmentId?: string | null;
  departmentName?: string | null;
  designationId?: string | null;
  designationName?: string | null;
  reportingManagerName?: string | null;
  activeSessionCount?: number;
  failedLoginAttempts?: number;
  lockedUntil?: string | null;
  lockedReason?: string | null;
  suspendedReason?: string | null;
  invitedAt?: string | null;
  invitationStatus?: 'pending' | 'accepted' | 'revoked' | 'expired' | null;
  deletedAt?: string | null;
  roles: Array<{
    id: string;
    code: string;
    name: string;
  }>;
}

export interface PermissionItem {
  id: string;
  code: string;
  module: string;
  action: string;
  category?: string | null;
  isSensitive?: boolean;
  description: string | null;
}

export interface RoleListItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  hierarchyLevel?: number;
  permissionIds: string[];
  userCount: number;
}

export interface RoleDetailResponse {
  role: RoleListItem;
  assignedUsers: Array<{
    id: string;
    fullName: string;
    email: string;
    status: string;
    departmentName: string | null;
  }>;
}
