import {
  changePasswordInputSchema,
  forgotPasswordInputSchema,
  loginInputSchema,
  resetPasswordInputSchema,
  strongPasswordSchema,
  verifyResetOtpInputSchema,
} from '@revotek/shared';
import type { AuthenticatedUserSummary } from '@/services/auth/auth.types';
import { ApiClientError } from '@/services/api/api-errors';

interface ZodLikeError {
  issues: ReadonlyArray<{
    path: ReadonlyArray<PropertyKey>;
    message: string;
  }>;
}

export {
  changePasswordInputSchema,
  forgotPasswordInputSchema,
  loginInputSchema,
  resetPasswordInputSchema,
  strongPasswordSchema,
  verifyResetOtpInputSchema,
};

export interface FormValidationResult<T> {
  success: true;
  data: T;
}

export interface FormValidationFailure {
  success: false;
  fieldErrors: Record<string, string>;
  formError: string;
}

export function extractZodFieldErrors(error: ZodLikeError): {
  fieldErrors: Record<string, string>;
  formError: string;
} {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0] ? String(issue.path[0]) : '_form';
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  const firstMessage =
    error.issues[0]?.message ?? 'Please review the highlighted fields.';
  return { fieldErrors, formError: firstMessage };
}

export function validateLoginForm(input: {
  identifier: string;
  password: string;
}):
  | FormValidationResult<{ identifier: string; password: string }>
  | FormValidationFailure {
  const trimmedIdentifier = input.identifier.trim();
  const fieldErrors: Record<string, string> = {};

  if (trimmedIdentifier.length < 2) {
    fieldErrors['identifier'] =
      'Enter your registered email, mobile number, or employee ID.';
  }
  if (!input.password) {
    fieldErrors['password'] = 'Password is required.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      fieldErrors,
      formError:
        fieldErrors['identifier'] ??
        fieldErrors['password'] ??
        'Enter valid login credentials.',
    };
  }

  const parsed = loginInputSchema.safeParse({
    identifier: trimmedIdentifier,
    password: input.password,
  });

  if (!parsed.success) {
    const mapped = extractZodFieldErrors(parsed.error);
    return { success: false, ...mapped };
  }

  return {
    success: true,
    data: {
      identifier: trimmedIdentifier,
      password: input.password,
    },
  };
}

export function validateAuthenticatedSummary(
  data: unknown,
  requireMobileSession: boolean,
): AuthenticatedUserSummary {
  if (!data || typeof data !== 'object') {
    throw new ApiClientError({
      message: 'Received an incomplete authentication response from the server.',
      code: 'INVALID_AUTH_RESPONSE',
      kind: 'server_error',
      statusCode: null,
    });
  }

  const candidate = data as Partial<AuthenticatedUserSummary>;
  const hasValidIdentity =
    typeof candidate.id === 'string' &&
    candidate.id.length > 0 &&
    typeof candidate.email === 'string' &&
    candidate.email.length > 0 &&
    typeof candidate.fullName === 'string' &&
    Array.isArray(candidate.roles) &&
    Array.isArray(candidate.permissions);

  if (!hasValidIdentity) {
    throw new ApiClientError({
      message: 'Received an invalid user identity payload from the server.',
      code: 'INVALID_AUTH_RESPONSE',
      kind: 'server_error',
      statusCode: null,
    });
  }

  if (requireMobileSession) {
    const session = candidate.session;
    const hasTokens =
      Boolean(session) &&
      typeof session?.accessToken === 'string' &&
      session.accessToken.trim().length > 0 &&
      typeof session?.refreshToken === 'string' &&
      session.refreshToken.trim().length > 0;

    if (!hasTokens) {
      throw new ApiClientError({
        message: 'Mobile session tokens were missing from the server response.',
        code: 'MISSING_SESSION_TOKENS',
        kind: 'server_error',
        statusCode: null,
      });
    }
  }

  return candidate as AuthenticatedUserSummary;
}
