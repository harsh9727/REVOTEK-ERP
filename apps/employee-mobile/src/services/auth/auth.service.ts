import { Platform } from 'react-native';
import { getMobileEnv } from '@/config/env';
import { apiClient } from '@/services/api/api-client';
import { ApiClientError } from '@/services/api/api-errors';
import { mobileQueryClient } from '@/services/query/query-client';
import type {
  AuthClientType,
  AuthUserState,
  AuthenticatedUserSummary,
  ChangePasswordInput,
  ForgotPasswordResponse,
  LogoutResult,
  MyHrProfileResponse,
  ResetPasswordInput,
  ResetPasswordResponse,
  UserDeviceSessionItem,
  VerifyResetOtpInput,
  VerifyResetOtpResponse,
} from '@/services/auth/auth.types';
import { validateAuthenticatedSummary } from '@/services/auth/auth.validation';
import {
  clearTokens,
  getOrCreateDeviceId,
  getRefreshToken,
  saveTokens,
} from '@/services/storage/secure-storage';

function getMobileClientType(): AuthClientType {
  return Platform.OS === 'ios' ? 'mobile_ios' : 'mobile_android';
}

function getMobileDeviceLabel(): string {
  const env = getMobileEnv();
  const osLabel = Platform.OS === 'ios' ? 'iOS' : Platform.OS === 'android' ? 'Android' : 'Web';
  return `${env.appName} (${osLabel})`;
}

export function toAuthUserState(summary: AuthenticatedUserSummary): AuthUserState {
  return {
    id: summary.id,
    email: summary.email,
    fullName: summary.fullName,
    phone: summary.phone ?? null,
    status: summary.status,
    mustChangePassword: Boolean(summary.mustChangePassword),
    lastLoginAt: summary.lastLoginAt ?? null,
    roles: summary.roles,
    permissions: summary.permissions,
    employee: summary.employee ?? null,
  };
}

export const authService = {
  async login(input: {
    identifier: string;
    password: string;
  }): Promise<AuthenticatedUserSummary> {
    const clientType = getMobileClientType();
    const deviceId = await getOrCreateDeviceId();
    const deviceLabel = getMobileDeviceLabel();

    const response = await apiClient.post<AuthenticatedUserSummary>(
      '/auth/login',
      {
        identifier: input.identifier.trim(),
        password: input.password,
        clientType,
        deviceId,
        deviceLabel,
      },
      {
        headers: {
          'X-Client-Type': clientType,
        },
      },
    );

    const validated = validateAuthenticatedSummary(response.data, true);
    const saved = await saveTokens(
      validated.session!.accessToken,
      validated.session!.refreshToken,
    );
    if (!saved) {
      await clearTokens();
      throw new ApiClientError({
        message: 'Unable to save session credentials securely on this device.',
        code: 'SECURE_STORAGE_WRITE_FAILED',
        kind: 'unknown',
        statusCode: null,
      });
    }

    return validated;
  },

  async refreshSession(): Promise<AuthenticatedUserSummary> {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) {
      throw new ApiClientError({
        message: 'Your session is no longer available. Please sign in again.',
        code: 'MISSING_REFRESH_TOKEN',
        kind: 'unauthorized',
        statusCode: 401,
      });
    }

    const deviceId = await getOrCreateDeviceId();
    const deviceLabel = getMobileDeviceLabel();

    const response = await apiClient.post<AuthenticatedUserSummary>(
      '/auth/refresh',
      {
        refreshToken,
        deviceId,
        deviceLabel,
      },
    );

    const validated = validateAuthenticatedSummary(response.data, true);
    const saved = await saveTokens(
      validated.session!.accessToken,
      validated.session!.refreshToken,
    );
    if (!saved) {
      await clearTokens();
      throw new ApiClientError({
        message: 'Unable to update rotated credentials securely. Please sign in again.',
        code: 'SECURE_STORAGE_WRITE_FAILED',
        kind: 'unauthorized',
        statusCode: null,
      });
    }

    return validated;
  },

  async getMe(): Promise<AuthenticatedUserSummary> {
    const response = await apiClient.get<AuthenticatedUserSummary>('/auth/me');
    return validateAuthenticatedSummary(response.data, false);
  },

  async getMyHrProfile(): Promise<MyHrProfileResponse> {
    const response = await apiClient.get<MyHrProfileResponse>('/hr/me');
    return response.data;
  },

  async listMySessions(): Promise<UserDeviceSessionItem[]> {
    const response = await apiClient.get<UserDeviceSessionItem[]>('/auth/sessions');
    return response.data;
  },

  async revokeMySession(sessionId: string): Promise<void> {
    await apiClient.delete<{ revoked: boolean }>(
      `/auth/sessions/${encodeURIComponent(sessionId)}`,
    );
  },

  async logout(): Promise<LogoutResult> {
    let serverRevoked = false;
    let warningMessage: string | null = null;

    try {
      await apiClient.post<{ loggedOut: boolean }>('/auth/logout');
      serverRevoked = true;
    } catch (err) {
      serverRevoked = false;
      if (err instanceof ApiClientError && err.kind === 'network_error') {
        warningMessage =
          'Signed out on this device, but server session revocation could not be confirmed offline.';
      } else {
        warningMessage =
          'Signed out locally; server session may already have expired or could not be revoked remotely.';
      }
    } finally {
      await clearTokens();
      mobileQueryClient.clear();
    }

    return {
      serverRevoked,
      localCleared: true,
      warningMessage,
    };
  },

  async logoutAll(): Promise<LogoutResult> {
    let serverRevoked = false;
    let warningMessage: string | null = null;

    try {
      await apiClient.post<{ loggedOutAll: boolean }>('/auth/logout-all');
      serverRevoked = true;
    } catch {
      serverRevoked = false;
      warningMessage =
        'Signed out locally, but could not confirm remote revocation across all devices.';
    } finally {
      await clearTokens();
      mobileQueryClient.clear();
    }

    return {
      serverRevoked,
      localCleared: true,
      warningMessage,
    };
  },

  async forgotPassword(email: string): Promise<ForgotPasswordResponse> {
    const response = await apiClient.post<ForgotPasswordResponse>(
      '/auth/forgot-password',
      { email: email.trim().toLowerCase() },
    );
    return response.data;
  },

  async resendResetOtp(email: string): Promise<ForgotPasswordResponse> {
    const response = await apiClient.post<ForgotPasswordResponse>(
      '/auth/resend-reset-otp',
      { email: email.trim().toLowerCase() },
    );
    return response.data;
  },

  async verifyResetOtp(input: VerifyResetOtpInput): Promise<VerifyResetOtpResponse> {
    const response = await apiClient.post<VerifyResetOtpResponse>(
      '/auth/verify-reset-otp',
      {
        email: input.email.trim().toLowerCase(),
        otp: input.otp.trim(),
      },
    );
    return response.data;
  },

  async resetPassword(input: ResetPasswordInput): Promise<ResetPasswordResponse> {
    const response = await apiClient.post<ResetPasswordResponse>(
      '/auth/reset-password',
      {
        resetToken: input.resetToken,
        newPassword: input.newPassword,
        confirmPassword: input.confirmPassword,
      },
    );
    return response.data;
  },

  async changePassword(input: ChangePasswordInput): Promise<{ passwordChanged: boolean }> {
    const response = await apiClient.post<{ passwordChanged: boolean }>(
      '/auth/change-password',
      input,
    );
    return response.data;
  },
};
