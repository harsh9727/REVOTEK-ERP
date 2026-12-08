import type {
  AuthClientType,
  AuthEmployeeSummary,
  AuthenticatedUserSummary,
  ChangePasswordInput,
  EmployeeItem,
  EmployeeProfileBundle,
  ForgotPasswordInput,
  ForgotPasswordResponse,
  LoginInput,
  MobileAuthSessionTokens,
  RefreshTokenInput,
  ResetPasswordInput,
  ResetPasswordResponse,
  UserDeviceSessionItem,
  VerifyResetOtpInput,
  VerifyResetOtpResponse,
} from '@revotek/shared';

export type {
  AuthClientType,
  AuthEmployeeSummary,
  AuthenticatedUserSummary,
  ChangePasswordInput,
  EmployeeItem,
  EmployeeProfileBundle,
  ForgotPasswordInput,
  ForgotPasswordResponse,
  LoginInput,
  MobileAuthSessionTokens,
  RefreshTokenInput,
  ResetPasswordInput,
  ResetPasswordResponse,
  UserDeviceSessionItem,
  VerifyResetOtpInput,
  VerifyResetOtpResponse,
};

export type MyHrProfileResponse =
  | {
      linked: false;
      employee: null;
      profile: null;
    }
  | {
      linked: true;
      employee: EmployeeItem;
      profile: EmployeeProfileBundle;
    };

export type AuthLifecycleStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticating'
  | 'authenticated'
  | 'refreshing'
  | 'loggingOut'
  | 'error';

export interface AuthUserState {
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
  employee: AuthEmployeeSummary | null;
}

export interface LogoutResult {
  serverRevoked: boolean;
  localCleared: boolean;
  warningMessage: string | null;
}

export interface AuthSessionMetadata {
  sessionId: string;
  deviceId: string | null;
  deviceType: string;
  expiresAt: string;
  refreshExpiresAt: string;
}
