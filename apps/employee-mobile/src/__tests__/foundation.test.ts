import axios, { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  platformOs: 'android' as 'android' | 'ios' | 'web',
  secureMap: new Map<string, string>(),
  throwOnSecureStore: false,
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockState.platformOs;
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
    if (mockState.throwOnSecureStore) throw new Error('keystore locked');
    return mockState.secureMap.get(key) ?? null;
  }),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    if (mockState.throwOnSecureStore) throw new Error('keystore locked');
    mockState.secureMap.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    if (mockState.throwOnSecureStore) throw new Error('keystore locked');
    mockState.secureMap.delete(key);
  }),
}));

import { resetMobileEnvCache, resolveMobileEnv } from '@/config/env';
import { BRAND_COLORS } from '@/constants/colors';
import {
  createApiHttpClient,
  resetApiHttpClient,
  setAccessTokenProvider,
} from '@/services/api/api-client';
import { ApiClientError, parseAxiosError } from '@/services/api/api-errors';
import { createMobileQueryClient } from '@/services/query/query-client';
import { SECURE_STORAGE_KEYS, secureStorage } from '@/services/storage/secure-storage';
import { getThemeForMode } from '@/theme/index';
import { MAIN_TABS } from '@/types/navigation';
import { getDisplayErrorInfo } from '@/utils/error-handler';
import { formatApiHostPreview, formatEnvironmentLabel } from '@/utils/formatters';

describe('Phase 3A Mobile App Foundation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    delete process.env.EXPO_PUBLIC_APP_ENV;
    mockState.platformOs = 'android';
    mockState.secureMap.clear();
    mockState.throwOnSecureStore = false;
    resetMobileEnvCache();
    resetApiHttpClient();
    setAccessTokenProvider(null);
  });

  afterEach(() => {
    process.env = originalEnv;
    vi.restoreAllMocks();
  });

  it('1. Defines exact Revotek brand colors, light default theme, dark theme tokens, and 5 navigation tabs', () => {
    expect(BRAND_COLORS.primaryBlue).toBe('#1769AA');
    expect(BRAND_COLORS.deepNavy).toBe('#102A43');
    expect(BRAND_COLORS.darkBlue).toBe('#0B3C68');
    expect(BRAND_COLORS.secondaryBlue).toBe('#3B82C4');
    expect(BRAND_COLORS.background).toBe('#F5F7FA');
    expect(BRAND_COLORS.surface).toBe('#FFFFFF');
    expect(BRAND_COLORS.textPrimary).toBe('#172B4D');
    expect(BRAND_COLORS.textSecondary).toBe('#64748B');
    expect(BRAND_COLORS.border).toBe('#E2E8F0');

    const light = getThemeForMode('light');
    const dark = getThemeForMode('dark');
    expect(light.isDark).toBe(false);
    expect(light.colors.primary).toBe('#1769AA');
    expect(dark.isDark).toBe(true);
    expect(dark.colors.background).not.toBe(light.colors.background);

    expect(MAIN_TABS.map((t) => t.title)).toEqual([
      'Home',
      'Tasks',
      'Attendance',
      'Alerts',
      'Profile',
    ]);
  });

  it('2. Resolves environment configuration safely for Android, iOS, and explicit URLs', () => {
    mockState.platformOs = 'android';
    expect(resolveMobileEnv().apiBaseUrl).toBe('http://10.0.2.2:4000/api/v1');

    mockState.platformOs = 'ios';
    expect(resolveMobileEnv().apiBaseUrl).toBe('http://localhost:4000/api/v1');

    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://erp.revotek.in/api/v1/';
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    const prodEnv = resolveMobileEnv();
    expect(prodEnv.apiBaseUrl).toBe('https://erp.revotek.in/api/v1');
    expect(formatEnvironmentLabel(prodEnv.appEnv)).toBe('Production');
    expect(formatApiHostPreview(prodEnv.apiBaseUrl)).toBe('https://erp.revotek.in/api/v1');

    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    expect(() => resolveMobileEnv()).toThrow(/EXPO_PUBLIC_API_BASE_URL/);
  });

  it('3. Normalizes HTTP error statuses, timeouts, network failures, and hides internal 500 server messages', () => {
    const makeHttpError = (
      status: number,
      data?: Record<string, unknown>,
      code?: string,
    ): AxiosError => {
      const err = new AxiosError(
        'Request failed',
        code ?? AxiosError.ERR_BAD_REQUEST,
        undefined,
        undefined,
        data !== undefined
          ? {
              status,
              statusText: 'ERR',
              headers: new AxiosHeaders({ 'x-request-id': 'req-hdr-1' }),
              config: { headers: new AxiosHeaders() },
              data,
            }
          : undefined,
      );
      return err;
    };

    const e401 = parseAxiosError(
      makeHttpError(401, {
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Token expired' },
        meta: { requestId: 'req-401' },
      }),
    );
    expect(e401.kind).toBe('unauthorized');
    expect(e401.statusCode).toBe(401);
    expect(e401.requestId).toBe('req-401');
    expect(getDisplayErrorInfo(e401).retryable).toBe(false);

    const e422 = parseAxiosError(
      makeHttpError(422, {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid payload',
          details: [{ field: 'identifier', message: 'Required' }],
        },
        meta: { requestId: 'req-422' },
      }),
    );
    expect(e422.kind).toBe('validation');
    expect(e422.details).toHaveLength(1);

    const e429 = parseAxiosError(makeHttpError(429, {}));
    expect(e429.kind).toBe('rate_limited');
    expect(getDisplayErrorInfo(e429).retryable).toBe(true);

    // 500 response must hide raw backend details
    const e500 = parseAxiosError(
      makeHttpError(500, {
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'relation postgres_secret_stack leaked' },
        meta: { requestId: 'req-500' },
      }),
    );
    expect(e500.kind).toBe('server_error');
    expect(e500.message).not.toContain('postgres_secret_stack');

    const timeoutErr = parseAxiosError(new AxiosError('timeout', 'ECONNABORTED'));
    expect(timeoutErr.kind).toBe('timeout');

    const netErr = parseAxiosError(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(netErr.kind).toBe('network_error');
  });

  it('4. SecureStorage adapter supports set/get/delete cleanly and fails safely on native storage errors', async () => {
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.accessToken, 'tok-abc')).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBe('tok-abc');
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken)).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();

    // Web falls back to non-persistent memory store rather than browser localStorage
    mockState.platformOs = 'web';
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.refreshToken, 'rt-web')).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.refreshToken)).toBe('rt-web');
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.refreshToken)).toBe(true);

    // Native keystore lock/failure never throws unhandled errors
    mockState.platformOs = 'android';
    mockState.throwOnSecureStore = true;
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.accessToken, 'tok-fail')).toBe(false);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken)).toBe(false);
  });

  it('5. API HTTP client attaches X-Request-Id and Bearer hooks cleanly and QueryClient skips 4xx retries', async () => {
    setAccessTokenProvider(async () => 'bearer-preview-token');
    const client = createApiHttpClient();

    client.defaults.adapter = async (config) => ({
      data: { success: true, data: { ok: true }, meta: { requestId: 'srv-1' } },
      status: 200,
      statusText: 'OK',
      headers: new AxiosHeaders(),
      config,
    });

    const response = await client.get('/health');
    expect(response.status).toBe(200);
    expect(response.config.headers.get('Authorization')).toBe('Bearer bearer-preview-token');
    expect(String(response.config.headers.get('X-Request-Id'))).toMatch(/^mob-/);

    const qc = createMobileQueryClient();
    const retryFn = qc.getDefaultOptions().queries?.retry as
      | ((failureCount: number, error: unknown) => boolean)
      | undefined;
    expect(retryFn).toBeTypeOf('function');
    expect(
      retryFn?.(
        0,
        new ApiClientError({
          message: 'Forbidden',
          code: 'FORBIDDEN',
          kind: 'forbidden',
          statusCode: 403,
        }),
      ),
    ).toBe(false);
    expect(
      retryFn?.(
        0,
        new ApiClientError({
          message: 'Down',
          code: 'SERVER_ERROR',
          kind: 'server_error',
          statusCode: 503,
        }),
      ),
    ).toBe(true);
    expect(axios.isAxiosError(new Error('plain'))).toBe(false);
  });
});
