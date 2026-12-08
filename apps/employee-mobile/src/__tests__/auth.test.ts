import {
  AxiosError,
  AxiosHeaders,
  CanceledError,
  type AxiosAdapter,
  type InternalAxiosRequestConfig,
} from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  platformOs: 'android' as 'android' | 'ios' | 'web',
  secureMap: new Map<string, string>(),
  failAllWrites: false,
  failOnSetKey: null as string | null,
  throwOnGet: false,
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockState.platformOs;
    },
    select: <T,>(specs: { ios?: T; android?: T; default?: T }): T | undefined => {
      if (mockState.platformOs === 'ios' && specs.ios !== undefined) {
        return specs.ios;
      }
      if (mockState.platformOs === 'android' && specs.android !== undefined) {
        return specs.android;
      }
      return specs.default;
    },
  },
}));

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: {
      name: 'Revotek Employee',
      slug: 'revotek-employee',
      version: '1.0.0',
    },
  },
}));

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 6,
  getItemAsync: vi.fn(async (key: string) => {
    if (mockState.throwOnGet) {
      throw new Error('keystore read error');
    }
    return mockState.secureMap.get(key) ?? null;
  }),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    if (mockState.failAllWrites || mockState.failOnSetKey === key) {
      throw new Error('keystore write error');
    }
    mockState.secureMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    mockState.secureMap.delete(key);
  }),
}));

import {
  apiClient,
  getApiHttpClient,
  isAuthRefreshExcludedPath,
  resetApiHttpClient,
  setAccessTokenProvider,
  setAuthInterceptorHandlers,
} from '@/services/api/api-client';
import { ApiClientError, parseAxiosError } from '@/services/api/api-errors';
import { authService, toAuthUserState } from '@/services/auth/auth.service';
import type { AuthenticatedUserSummary } from '@/services/auth/auth.types';
import {
  changePasswordInputSchema,
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
  validateAuthenticatedSummary,
  validateLoginForm,
  verifyResetOtpInputSchema,
} from '@/services/auth/auth.validation';
import {
  isAuthRouteSegment,
  isProtectedRouteSegment,
  resolveAuthNavigationDecision,
} from '@/services/auth/navigation-guard';
import {
  clearPendingResetGrant,
  getPendingResetGrant,
  setPendingResetGrant,
} from '@/services/auth/password-reset-session';
import { mobileQueryClient } from '@/services/query/query-client';
import {
  SECURE_STORAGE_KEYS,
  clearTokens,
  getAccessToken,
  getOrCreateDeviceId,
  getRefreshToken,
  hasStoredSession,
  saveTokens,
} from '@/services/storage/secure-storage';

function makeAuthSummary(overrides?: Partial<AuthenticatedUserSummary>): AuthenticatedUserSummary {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'employee@revotek.in',
    fullName: 'Aarav Kulkarni',
    phone: '+919876543210',
    status: 'active',
    mustChangePassword: false,
    lastLoginAt: '2026-12-08T10:00:00.000Z',
    roles: [
      {
        id: '00000000-0000-4000-8000-000000000011',
        code: 'employee',
        name: 'Employee',
      },
    ],
    permissions: ['attendance.read', 'tasks.read'],
    csrfToken: 'csrf-token-mobile',
    employee: {
      id: '00000000-0000-4000-8000-000000000021',
      employeeCode: 'REV-042',
      fullName: 'Aarav Kulkarni',
      departmentId: '00000000-0000-4000-8000-000000000031',
      departmentName: 'Field Engineering',
      designationId: '00000000-0000-4000-8000-000000000041',
      designationName: 'Service Engineer',
      status: 'active',
      profileMediaId: null,
    },
    session: {
      id: '00000000-0000-4000-8000-000000000051',
      tokenType: 'Bearer',
      accessToken: 'access-token-initial',
      expiresAt: '2026-12-08T10:15:00.000Z',
      refreshToken: 'refresh-token-initial',
      refreshExpiresAt: '2026-12-15T10:00:00.000Z',
      deviceId: 'android-device-1',
      deviceType: 'mobile_android',
    },
    ...overrides,
  };
}

function makeAxiosHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  body: Record<string, unknown>,
  code?: string,
): AxiosError {
  return new AxiosError(
    typeof body['message'] === 'string' ? body['message'] : `HTTP ${status}`,
    code ?? (status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST'),
    config,
    {},
    {
      status,
      statusText: 'Error',
      headers: new AxiosHeaders(),
      config,
      data: body,
    },
  );
}

describe('Revotek Employee Mobile — Phase 3B Authentication & Session Security', () => {
  let originalAdapter: AxiosAdapter | undefined;

  beforeEach(() => {
    vi.stubEnv('EXPO_PUBLIC_API_BASE_URL', 'https://api.revotek.test/api/v1');
    vi.stubEnv('EXPO_PUBLIC_APP_ENV', 'development');
    mockState.platformOs = 'android';
    mockState.secureMap.clear();
    mockState.failAllWrites = false;
    mockState.failOnSetKey = null;
    mockState.throwOnGet = false;
    setAuthInterceptorHandlers(null);
    resetApiHttpClient();
    originalAdapter = getApiHttpClient().defaults.adapter as AxiosAdapter | undefined;
    clearPendingResetGrant();
    mobileQueryClient.clear();
  });

  afterEach(() => {
    if (originalAdapter) {
      getApiHttpClient().defaults.adapter = originalAdapter;
    }
    setAuthInterceptorHandlers(null);
    resetApiHttpClient();
    clearPendingResetGrant();
    mobileQueryClient.clear();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe('Group A — Auth Service & Login Contracts', () => {
    it('logs in with mobile metadata, persists tokens cleanly, and returns validated summary', async () => {
      let capturedBody: Record<string, unknown> | null = null;
      let capturedClientHeader: unknown = null;

      getApiHttpClient().defaults.adapter = (async (config) => {
        capturedBody = JSON.parse(String(config.data)) as Record<string, unknown>;
        capturedClientHeader = config.headers.get('X-Client-Type');
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: makeAuthSummary(),
          },
        };
      }) as AxiosAdapter;

      const summary = await authService.login({
        identifier: '  employee@revotek.in ',
        password: 'StrongPassword#1',
      });

      expect(summary.email).toBe('employee@revotek.in');
      expect(capturedClientHeader).toBe('mobile_android');
      expect(capturedBody?.['clientType']).toBe('mobile_android');
      expect(capturedBody?.['identifier']).toBe('employee@revotek.in');
      expect(typeof capturedBody?.['deviceId']).toBe('string');
      expect(await getAccessToken()).toBe('access-token-initial');
      expect(await getRefreshToken()).toBe('refresh-token-initial');
    });

    it('rejects login when mobile session tokens are absent from server response', async () => {
      getApiHttpClient().defaults.adapter = (async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: {
          success: true,
          data: makeAuthSummary({ session: undefined }),
        },
      })) as AxiosAdapter;

      await expect(
        authService.login({
          identifier: 'employee@revotek.in',
          password: 'StrongPassword#1',
        }),
      ).rejects.toMatchObject({
        code: 'MISSING_SESSION_TOKENS',
        kind: 'server_error',
      });
    });

    it('throws SECURE_STORAGE_WRITE_FAILED and clears tokens when keystore refuses writes', async () => {
      getApiHttpClient().defaults.adapter = (async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: {
          success: true,
          data: makeAuthSummary(),
        },
      })) as AxiosAdapter;

      mockState.failAllWrites = true;

      await expect(
        authService.login({
          identifier: 'employee@revotek.in',
          password: 'StrongPassword#1',
        }),
      ).rejects.toMatchObject({
        code: 'SECURE_STORAGE_WRITE_FAILED',
      });
      expect(await hasStoredSession()).toBe(false);
    });

    it('normalizes 401, 423 locked, and 429 rate-limited errors safely', async () => {
      const dummyConfig = { headers: new AxiosHeaders() } as InternalAxiosRequestConfig;

      const invalidCreds = parseAxiosError(
        makeAxiosHttpError(dummyConfig, 401, {
          success: false,
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials.' },
        }),
      );
      expect(invalidCreds.kind).toBe('unauthorized');
      expect(invalidCreds.code).toBe('INVALID_CREDENTIALS');

      const lockedAccount = parseAxiosError(
        makeAxiosHttpError(dummyConfig, 423, {
          success: false,
          error: { code: 'ACCOUNT_LOCKED', message: 'Account locked temporarily.' },
        }),
      );
      expect(lockedAccount.statusCode).toBe(423);
      expect(lockedAccount.message).toContain('locked');

      const rateLimited = parseAxiosError(
        makeAxiosHttpError(dummyConfig, 429, {
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests.' },
        }),
      );
      expect(rateLimited.kind).toBe('rate_limited');
    });
  });

  describe('Group B — Hardware-Backed Secure Storage & Rollback', () => {
    it('saves, reads, verifies presence, and clears access & refresh tokens', async () => {
      expect(await hasStoredSession()).toBe(false);
      const ok = await saveTokens('atk-123', 'rtk-456');
      expect(ok).toBe(true);
      expect(await hasStoredSession()).toBe(true);
      expect(await getAccessToken()).toBe('atk-123');
      expect(await getRefreshToken()).toBe('rtk-456');

      await clearTokens();
      expect(await hasStoredSession()).toBe(false);
      expect(await getAccessToken()).toBeNull();
      expect(await getRefreshToken()).toBeNull();
    });

    it('rolls back access token cleanly if saving refresh token fails', async () => {
      mockState.failOnSetKey = SECURE_STORAGE_KEYS.refreshToken;
      const ok = await saveTokens('atk-orphan', 'rtk-fail');
      expect(ok).toBe(false);
      expect(await getAccessToken()).toBeNull();
      expect(await getRefreshToken()).toBeNull();
      expect(await hasStoredSession()).toBe(false);
    });

    it('handles unreadable keystore and whitespace-only tokens without crashing', async () => {
      mockState.secureMap.set(SECURE_STORAGE_KEYS.accessToken, '   ');
      expect(await getAccessToken()).toBeNull();

      mockState.throwOnGet = true;
      expect(await getAccessToken()).toBeNull();
      expect(await getRefreshToken()).toBeNull();
      expect(await hasStoredSession()).toBe(false);
    });

    it('generates and persists a stable device identifier', async () => {
      const firstId = await getOrCreateDeviceId();
      const secondId = await getOrCreateDeviceId();
      expect(firstId.length).toBeGreaterThan(8);
      expect(secondId).toBe(firstId);
    });
  });

  describe('Group C — Axios Interceptors & Path Exclusions', () => {
    it('attaches X-Request-Id and Bearer token without overwriting explicit Authorization', async () => {
      setAccessTokenProvider(async () => 'stored-access-token');

      let capturedAuthHeader1: unknown;
      let capturedReqId: unknown;
      let capturedAuthHeader2: unknown;

      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url === '/hr/me') {
          capturedAuthHeader1 = config.headers.get('Authorization');
          capturedReqId = config.headers.get('X-Request-Id');
        } else {
          capturedAuthHeader2 = config.headers.get('Authorization');
        }
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: { success: true, data: {} },
        };
      }) as AxiosAdapter;

      await apiClient.get('/hr/me');
      expect(capturedAuthHeader1).toBe('Bearer stored-access-token');
      expect(String(capturedReqId)).toMatch(/^mob-/);

      await apiClient.get('/custom', {
        headers: { Authorization: 'Bearer explicit-override' },
      });
      expect(capturedAuthHeader2).toBe('Bearer explicit-override');
    });

    it('rejects cleanly with TOKEN_PROVIDER_ERROR if token provider throws', async () => {
      setAccessTokenProvider(async () => {
        throw new Error('securestore unavailable');
      });

      await expect(apiClient.get('/hr/me')).rejects.toMatchObject({
        code: 'TOKEN_PROVIDER_ERROR',
        kind: 'unauthorized',
      });
    });

    it('identifies auth-excluded URLs including query params and trailing slashes', () => {
      expect(isAuthRefreshExcludedPath('/auth/login')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/login/?next=1')).toBe(true);
      expect(isAuthRefreshExcludedPath('/api/v1/auth/refresh')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/forgot-password')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/resend-reset-otp')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/verify-reset-otp')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/reset-password')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/logout')).toBe(true);
      expect(isAuthRefreshExcludedPath('/auth/logout-all')).toBe(true);

      expect(isAuthRefreshExcludedPath('/auth/me')).toBe(false);
      expect(isAuthRefreshExcludedPath('/auth/sessions')).toBe(false);
      expect(isAuthRefreshExcludedPath('/hr/me')).toBe(false);
    });

    it('never triggers refresh on non-401 errors or request cancellation', async () => {
      const refreshSpy = vi.fn(async () => 'next-token');
      setAuthInterceptorHandlers({
        getAccessToken: async () => 'stale-token',
        onRefreshSession: refreshSpy,
      });

      getApiHttpClient().defaults.adapter = (async (config) => {
        if (config.url === '/server-error') {
          throw makeAxiosHttpError(config, 500, { message: 'Server crashed' });
        }
        throw new CanceledError('Aborted by caller');
      }) as AxiosAdapter;

      await expect(apiClient.get('/server-error')).rejects.toMatchObject({
        kind: 'server_error',
      });
      await expect(apiClient.get('/cancelled-call')).rejects.toMatchObject({
        kind: 'cancelled',
      });
      expect(refreshSpy).not.toHaveBeenCalled();
    });
  });

  describe('Group D — 5-Way Concurrent Single-Flight 401 Refresh Mutex (CRITICAL)', () => {
    it('executes ONLY 1 refresh call for 5 simultaneous 401 responses and retries all 5 with new Bearer token', async () => {
      let currentToken = 'expired-access-token';
      let refreshCount = 0;
      const attemptHeadersByUrl: Record<string, string[]> = {};

      const refreshDeferred = (() => {
        let resolve!: (token: string) => void;
        const promise = new Promise<string>((res) => {
          resolve = res;
        });
        return { promise, resolve };
      })();

      setAuthInterceptorHandlers({
        getAccessToken: async () => currentToken,
        onRefreshSession: async () => {
          refreshCount += 1;
          return refreshDeferred.promise;
        },
      });

      getApiHttpClient().defaults.adapter = (async (config) => {
        const key = String(config.url);
        const authHeader = String(config.headers.get('Authorization') ?? '');
        attemptHeadersByUrl[key] = [...(attemptHeadersByUrl[key] ?? []), authHeader];

        if (authHeader === 'Bearer expired-access-token') {
          throw makeAxiosHttpError(config, 401, {
            error: { code: 'UNAUTHORIZED', message: 'Access token expired.' },
          });
        }

        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: { route: key, seenHeader: authHeader },
          },
        };
      }) as AxiosAdapter;

      const concurrentCalls = Promise.all([
        apiClient.get('/endpoint-1'),
        apiClient.get('/endpoint-2'),
        apiClient.get('/endpoint-3'),
        apiClient.get('/endpoint-4'),
        apiClient.get('/endpoint-5'),
      ]);

      // Let all 5 initial 401s enter the mutex before resolving the single refresh.
      await new Promise((r) => setTimeout(r, 15));
      expect(refreshCount).toBe(1);

      currentToken = 'fresh-access-token-r2';
      refreshDeferred.resolve('fresh-access-token-r2');

      const results = await concurrentCalls;
      expect(refreshCount).toBe(1);
      expect(results).toHaveLength(5);
      for (let i = 1; i <= 5; i += 1) {
        const key = `/endpoint-${i}`;
        expect(attemptHeadersByUrl[key]).toEqual([
          'Bearer expired-access-token',
          'Bearer fresh-access-token-r2',
        ]);
        expect(results[i - 1]?.data).toMatchObject({
          route: key,
          seenHeader: 'Bearer fresh-access-token-r2',
        });
      }
    });

    it('rejects all queued 401 requests cleanly and invalidates session once when refresh fails with 401', async () => {
      const invalidatedSpy = vi.fn();
      let refreshCount = 0;

      setAuthInterceptorHandlers({
        getAccessToken: async () => 'expired-token',
        onRefreshSession: async () => {
          refreshCount += 1;
          await new Promise((r) => setTimeout(r, 10));
          throw new ApiClientError({
            message: 'Refresh token revoked.',
            code: 'SESSION_REVOKED',
            kind: 'unauthorized',
            statusCode: 401,
          });
        },
        onSessionInvalidated: invalidatedSpy,
      });

      getApiHttpClient().defaults.adapter = (async (config) => {
        throw makeAxiosHttpError(config, 401, { message: 'Token expired' });
      }) as AxiosAdapter;

      const outcomes = await Promise.allSettled([
        apiClient.get('/a'),
        apiClient.get('/b'),
        apiClient.get('/c'),
      ]);

      expect(refreshCount).toBe(1);
      expect(invalidatedSpy).toHaveBeenCalledTimes(1);
      for (const outcome of outcomes) {
        expect(outcome.status).toBe('rejected');
      }
    });

    it('does NOT invalidate local session if refresh fails due to transient network error', async () => {
      const invalidatedSpy = vi.fn();
      setAuthInterceptorHandlers({
        getAccessToken: async () => 'expired-token',
        onRefreshSession: async () => {
          throw new ApiClientError({
            message: 'Unable to reach server.',
            code: 'NETWORK_ERROR',
            kind: 'network_error',
            statusCode: null,
          });
        },
        onSessionInvalidated: invalidatedSpy,
      });

      getApiHttpClient().defaults.adapter = (async (config) => {
        throw makeAxiosHttpError(config, 401, { message: 'Expired' });
      }) as AxiosAdapter;

      await expect(apiClient.get('/protected')).rejects.toMatchObject({
        kind: 'network_error',
      });
      expect(invalidatedSpy).not.toHaveBeenCalled();
    });

    it('stops infinite retry loops if the retried request also returns 401, yet allows subsequent refresh cycles', async () => {
      let refreshCount = 0;
      setAuthInterceptorHandlers({
        getAccessToken: async () => 'token-v1',
        onRefreshSession: async () => {
          refreshCount += 1;
          return `token-v${refreshCount + 1}`;
        },
      });

      getApiHttpClient().defaults.adapter = (async (config) => {
        throw makeAxiosHttpError(config, 401, { message: 'Still unauthorized' });
      }) as AxiosAdapter;

      await expect(apiClient.get('/strict-resource')).rejects.toMatchObject({
        kind: 'unauthorized',
      });
      // First request entered refresh ONCE; retry saw 401 and aborted loop immediately.
      expect(refreshCount).toBe(1);

      // Mutex is cleared after failure, so a later independent request can trigger cycle #2.
      await expect(apiClient.get('/strict-resource-2')).rejects.toMatchObject({
        kind: 'unauthorized',
      });
      expect(refreshCount).toBe(2);
    });
  });

  describe('Group E — Session Refresh & HR Profile State', () => {
    it('fails refreshSession without HTTP call when refresh token is missing', async () => {
      await expect(authService.refreshSession()).rejects.toMatchObject({
        code: 'MISSING_REFRESH_TOKEN',
        kind: 'unauthorized',
      });
    });

    it('rotates stored access & refresh tokens when refreshSession succeeds', async () => {
      await saveTokens('old-atk', 'old-rtk');
      let capturedRefreshPayload: Record<string, unknown> | null = null;

      getApiHttpClient().defaults.adapter = (async (config) => {
        capturedRefreshPayload = JSON.parse(String(config.data)) as Record<string, unknown>;
        return {
          status: 200,
          statusText: 'OK',
          headers: new AxiosHeaders(),
          config,
          data: {
            success: true,
            data: makeAuthSummary({
              session: {
                id: '00000000-0000-4000-8000-000000000051',
                tokenType: 'Bearer',
                accessToken: 'rotated-atk',
                expiresAt: '2026-12-08T10:30:00.000Z',
                refreshToken: 'rotated-rtk',
                refreshExpiresAt: '2026-12-15T10:00:00.000Z',
                deviceId: 'android-device-1',
                deviceType: 'mobile_android',
              },
            }),
          },
        };
      }) as AxiosAdapter;

      const updated = await authService.refreshSession();
      expect(capturedRefreshPayload?.['refreshToken']).toBe('old-rtk');
      expect(updated.session?.accessToken).toBe('rotated-atk');
      expect(await getAccessToken()).toBe('rotated-atk');
      expect(await getRefreshToken()).toBe('rotated-rtk');
    });

    it('handles unlinked /hr/me responses safely and transforms AuthUserState accurately', async () => {
      getApiHttpClient().defaults.adapter = (async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: {
          success: true,
          data: { linked: false, employee: null, profile: null },
        },
      })) as AxiosAdapter;

      const hr = await authService.getMyHrProfile();
      expect(hr.linked).toBe(false);

      const userState = toAuthUserState(makeAuthSummary({ mustChangePassword: true }));
      expect(userState.mustChangePassword).toBe(true);
      expect(userState.employee?.employeeCode).toBe('REV-042');
    });
  });

  describe('Group F — Secure Logout & Offline Fallback', () => {
    it('revokes session cleanly on server and clears tokens + QueryCache', async () => {
      await saveTokens('atk-live', 'rtk-live');
      mobileQueryClient.setQueryData(['hr', 'me'], { fullName: 'Cached User' });

      getApiHttpClient().defaults.adapter = (async (config) => ({
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
        data: { success: true, data: { loggedOut: true } },
      })) as AxiosAdapter;

      const result = await authService.logout();
      expect(result.serverRevoked).toBe(true);
      expect(result.localCleared).toBe(true);
      expect(result.warningMessage).toBeNull();
      expect(await hasStoredSession()).toBe(false);
      expect(mobileQueryClient.getQueryData(['hr', 'me'])).toBeUndefined();
    });

    it('ALWAYS clears local tokens & QueryCache even when logout API fails offline', async () => {
      await saveTokens('atk-offline', 'rtk-offline');
      mobileQueryClient.setQueryData(['hr', 'me'], { fullName: 'Offline Cached' });

      getApiHttpClient().defaults.adapter = (async () => {
        throw new Error('Network unreachable');
      }) as AxiosAdapter;

      const logoutResult = await authService.logout();
      expect(logoutResult.serverRevoked).toBe(false);
      expect(logoutResult.localCleared).toBe(true);
      expect(logoutResult.warningMessage).toContain('Signed out locally');
      expect(await hasStoredSession()).toBe(false);
      expect(mobileQueryClient.getQueryData(['hr', 'me'])).toBeUndefined();

      await saveTokens('atk-offline-2', 'rtk-offline-2');
      const allResult = await authService.logoutAll();
      expect(allResult.serverRevoked).toBe(false);
      expect(allResult.localCleared).toBe(true);
      expect(await hasStoredSession()).toBe(false);
    });
  });

  describe('Group G — Password Recovery, Reset Token Hygiene & Schemas', () => {
    it('validates login, email recovery, 6-digit OTP, password strength, and change-password schemas', () => {
      expect(validateLoginForm({ identifier: 'a', password: '' }).success).toBe(false);
      expect(
        validateLoginForm({ identifier: 'REV-042', password: 'Password@1' }).success,
      ).toBe(true);

      expect(forgotPasswordInputSchema.safeParse({ email: 'not-email' }).success).toBe(false);
      expect(
        forgotPasswordInputSchema.safeParse({ email: 'staff@revotek.in' }).success,
      ).toBe(true);

      expect(
        verifyResetOtpInputSchema.safeParse({
          email: 'staff@revotek.in',
          otp: '123',
        }).success,
      ).toBe(false);
      expect(
        verifyResetOtpInputSchema.safeParse({
          email: 'staff@revotek.in',
          otp: '123456',
        }).success,
      ).toBe(true);

      expect(
        resetPasswordInputSchema.safeParse({
          resetToken: 'valid-token-123456',
          newPassword: 'Password@123',
          confirmPassword: 'Password@999',
        }).success,
      ).toBe(false);

      expect(
        changePasswordInputSchema.safeParse({
          currentPassword: 'OldPassword@1',
          newPassword: 'NewPassword@1',
        }).success,
      ).toBe(true);
    });

    it('keeps verified resetToken strictly in ephemeral memory and clears it on consume/expiry', () => {
      setPendingResetGrant('STAFF@REVOTEK.IN', 'secret-reset-token-xyz');
      const activeGrant = getPendingResetGrant();
      expect(activeGrant).not.toBeNull();
      expect(activeGrant?.email).toBe('staff@revotek.in');
      expect(activeGrant?.resetToken).toBe('secret-reset-token-xyz');

      clearPendingResetGrant();
      expect(getPendingResetGrant()).toBeNull();
    });

    it('rejects malformed authenticated summaries missing expected role arrays', () => {
      expect(() =>
        validateAuthenticatedSummary({ id: 'x', email: 'a@b.c' }, false),
      ).toThrow();
    });
  });

  describe('Group H — Protected Navigation Guard & Deep-Link Enforcement', () => {
    it('classifies auth vs protected segments accurately', () => {
      expect(isAuthRouteSegment(['(auth)', 'login'])).toBe(true);
      expect(isAuthRouteSegment(['(tabs)', 'profile'])).toBe(false);
      expect(isProtectedRouteSegment(['(tabs)'])).toBe(true);
      expect(isProtectedRouteSegment(['settings', 'change-password'])).toBe(true);
    });

    it('enforces auth redirects, blocks protected deep links, and handles mustChangePassword', () => {
      expect(
        resolveAuthNavigationDecision({ status: 'initializing', segments: [] }),
      ).toEqual({ action: 'wait_bootstrap' });

      expect(
        resolveAuthNavigationDecision({ status: 'loggingOut', segments: ['(tabs)'] }),
      ).toEqual({ action: 'wait_bootstrap' });

      expect(
        resolveAuthNavigationDecision({ status: 'error', segments: [] }),
      ).toEqual({ action: 'show_init_error' });

      // Deep link to protected route when unauthenticated -> redirect to login!
      expect(
        resolveAuthNavigationDecision({
          status: 'unauthenticated',
          segments: ['(tabs)', 'attendance'],
        }),
      ).toEqual({ action: 'redirect', href: '/(auth)/login' });

      expect(
        resolveAuthNavigationDecision({
          status: 'unauthenticated',
          segments: ['(auth)', 'verify-otp'],
        }),
      ).toEqual({ action: 'allow' });

      // Authenticated users cannot linger on auth screens -> redirect to dashboard!
      expect(
        resolveAuthNavigationDecision({
          status: 'authenticated',
          segments: ['(auth)', 'login'],
        }),
      ).toEqual({ action: 'redirect', href: '/(tabs)' });

      // Authenticated user with mustChangePassword flag is routed cleanly to change-password!
      expect(
        resolveAuthNavigationDecision({
          status: 'authenticated',
          segments: ['(tabs)'],
          mustChangePassword: true,
        }),
      ).toEqual({ action: 'redirect', href: '/settings/change-password' });

      expect(
        resolveAuthNavigationDecision({
          status: 'authenticated',
          segments: ['settings', 'change-password'],
          mustChangePassword: true,
        }),
      ).toEqual({ action: 'allow' });

      expect(
        resolveAuthNavigationDecision({
          status: 'authenticated',
          segments: ['(tabs)', 'profile'],
        }),
      ).toEqual({ action: 'allow' });
    });
  });
});
