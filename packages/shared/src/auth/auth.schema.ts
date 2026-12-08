import { z } from 'zod';

export const authClientTypeSchema = z.enum(['web', 'mobile_android', 'mobile_ios']);
export type AuthClientType = z.infer<typeof authClientTypeSchema>;

export const loginInputSchema = z
  .object({
    email: z.string().trim().toLowerCase().optional(),
    identifier: z.string().trim().min(2, 'Enter email, mobile, or employee ID').max(160).optional(),
    password: z.string().min(1, 'Password is required').max(128),
    clientType: authClientTypeSchema.optional(),
    deviceId: z.string().trim().min(1).max(128).optional(),
    deviceLabel: z.string().trim().min(1).max(160).optional(),
  })
  .refine((d) => Boolean(d.email || d.identifier), {
    path: ['email'],
    message: 'Enter a valid email address',
  })
  .refine((d) => !d.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email), {
    path: ['email'],
    message: 'Enter a valid email address',
  });

export type LoginInput = z.infer<typeof loginInputSchema>;

export const refreshTokenInputSchema = z.object({
  refreshToken: z.string().trim().min(16, 'Refresh token is invalid or missing').max(256),
  deviceId: z.string().trim().min(1).max(128).optional(),
  deviceLabel: z.string().trim().min(1).max(160).optional(),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenInputSchema>;

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const changePasswordInputSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPasswordSchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordInputSchema>;

export const forgotPasswordInputSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;

export const verifyResetOtpInputSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification OTP'),
});

export type VerifyResetOtpInput = z.infer<typeof verifyResetOtpInputSchema>;

export const resetPasswordInputSchema = z
  .object({
    resetToken: z.string().trim().min(16, 'Reset token is invalid or missing').max(256),
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;

export interface ForgotPasswordResponse {
  message: string;
  expiresInMinutes: number;
}

export interface VerifyResetOtpResponse {
  message: string;
  resetToken: string;
}

export interface ResetPasswordResponse {
  message: string;
}

export interface AuthEmployeeSummary {
  id: string;
  employeeCode: string;
  fullName: string;
  departmentId: string | null;
  departmentName: string | null;
  designationId: string | null;
  designationName: string | null;
  status: string;
  profileMediaId: string | null;
}

export interface MobileAuthSessionTokens {
  id: string;
  tokenType: 'Bearer';
  accessToken: string;
  expiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  deviceId: string | null;
  deviceType: string;
}

export interface UserDeviceSessionItem {
  id: string;
  deviceType: string;
  deviceLabel: string | null;
  deviceId: string | null;
  ipAddress: string | null;
  lastSeenAt: string;
  lastRefreshedAt: string | null;
  expiresAt: string;
  refreshExpiresAt: string | null;
  createdAt: string;
  isCurrent: boolean;
}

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
  employee?: AuthEmployeeSummary | null;
  session?: MobileAuthSessionTokens;
}
