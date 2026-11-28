import { z } from 'zod';

export const loginInputSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export type LoginInput = z.infer<typeof loginInputSchema>;

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
});

export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;

export interface AuthenticatedUserSummary {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: 'active' | 'inactive' | 'locked';
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  roles: Array<{
    id: string;
    code: string;
    name: string;
  }>;
  permissions: string[];
  csrfToken: string;
}
