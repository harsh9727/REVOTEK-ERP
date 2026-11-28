import { z } from 'zod';
import { paginationQuerySchema } from '../api/response.js';

export const USER_STATUSES = ['active', 'inactive', 'locked'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const createUserInputSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(150),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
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
});

export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const updateUserInputSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  status: z.enum(USER_STATUSES).optional(),
  mustChangePassword: z.boolean().optional(),
  roleIds: z.array(z.string().uuid()).min(1, 'At least one role is required').optional(),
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

export const listUsersQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['all', ...USER_STATUSES]).default('all'),
  roleId: z.string().uuid().optional(),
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
  permissionIds: z.array(z.string().uuid()),
});

export type CreateRoleInput = z.infer<typeof createRoleInputSchema>;

export const updateRoleInputSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
  permissionIds: z.array(z.string().uuid()).optional(),
});

export type UpdateRoleInput = z.infer<typeof updateRoleInputSchema>;

export interface UserListItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: UserStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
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
  description: string | null;
}

export interface RoleListItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  isActive: boolean;
  permissionIds: string[];
  userCount: number;
}
