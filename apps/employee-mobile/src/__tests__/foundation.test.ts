import { createRequire } from 'node:module';
import React, { type ReactNode } from 'react';
import { AxiosError, AxiosHeaders, CanceledError } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nodeRequire = createRequire(import.meta.url);
const { renderToStaticMarkup } = nodeRequire('react-dom/server') as {
  renderToStaticMarkup: (element: ReactNode) => string;
};

const mockState = vi.hoisted(() => ({
  platformOs: 'android' as 'android' | 'ios' | 'web',
  secureMap: new Map<string, string>(),
  throwOnSecureStore: false,
}));

vi.mock('react-native', () => {
  const createStub = (tag: string) =>
    function StubComponent(props: { children?: ReactNode } & Record<string, unknown>) {
      return React.createElement(tag, { 'data-rn': tag }, props.children);
    };
  return {
    Platform: {
      get OS() {
        return mockState.platformOs;
      },
      select: <T,>(specs: { ios?: T; android?: T; default?: T }): T | undefined => {
        if (mockState.platformOs === 'ios' && specs.ios !== undefined) return specs.ios;
        if (mockState.platformOs === 'android' && specs.android !== undefined) return specs.android;
        return specs.default;
      },
    },
    StyleSheet: {
      create: <T extends Record<string, unknown>>(styles: T): T => styles,
    },
    View: createStub('div'),
    Text: createStub('span'),
    Pressable: createStub('button'),
    ScrollView: createStub('div'),
    KeyboardAvoidingView: createStub('div'),
    ActivityIndicator: createStub('div'),
    TextInput: createStub('input'),
  };
});

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: function SafeAreaStub(props: { children?: ReactNode }) {
    return React.createElement('div', { 'data-rn': 'SafeAreaView' }, props.children);
  },
  SafeAreaProvider: function SafeAreaProviderStub(props: { children?: ReactNode }) {
    return React.createElement('div', null, props.children);
  },
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock('expo-router', () => ({
  useRouter: () => ({
    back: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('lucide-react-native', () => {
  const icon = (name: string) =>
    function IconStub() {
      return React.createElement('svg', { 'data-icon': name });
    };
  return {
    AlertTriangle: icon('AlertTriangle'),
    ArrowLeft: icon('ArrowLeft'),
    Info: icon('Info'),
    KeyRound: icon('KeyRound'),
    Moon: icon('Moon'),
    Sun: icon('Sun'),
  };
});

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

import SettingsScreen from '../../app/settings/index';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import {
  getMobileEnvSafe,
  resetMobileEnvCache,
  resolveMobileEnv,
  validateAndNormalizeApiBaseUrl,
} from '@/config/env';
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
import { ThemeProvider } from '@/theme/ThemeProvider';
import { MAIN_TABS } from '@/types/navigation';
import { getDisplayErrorInfo } from '@/utils/error-handler';
import { formatApiHostPreview, formatEnvironmentLabel } from '@/utils/formatters';

describe('Phase 3A.1 Mobile App Foundation Hardening', () => {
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

  it('2. AUD-03: Validates URLs strictly, enforces HTTPS in staging/production, preserves /api/v1, and rejects malformed/credential URLs', () => {
    // Development URLs: Android emulator, iOS simulator, physical device LAN
    mockState.platformOs = 'android';
    expect(resolveMobileEnv().apiBaseUrl).toBe('http://10.0.2.2:4000/api/v1');

    mockState.platformOs = 'ios';
    expect(resolveMobileEnv().apiBaseUrl).toBe('http://localhost:4000/api/v1');

    expect(validateAndNormalizeApiBaseUrl('http://192.168.1.45:4000/api/v1/', 'development')).toBe(
      'http://192.168.1.45:4000/api/v1',
    );

    // Valid HTTPS staging & production with trailing slash normalization
    process.env.EXPO_PUBLIC_APP_ENV = 'staging';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://staging.example.invalid/api/v1///';
    const stagingEnv = resolveMobileEnv();
    expect(stagingEnv.apiBaseUrl).toBe('https://staging.example.invalid/api/v1');
    expect(formatEnvironmentLabel(stagingEnv.appEnv)).toBe('Staging');

    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'https://api.example.invalid/api/v1/';
    const prodEnv = resolveMobileEnv();
    expect(prodEnv.apiBaseUrl).toBe('https://api.example.invalid/api/v1');
    expect(formatEnvironmentLabel(prodEnv.appEnv)).toBe('Production');
    expect(formatApiHostPreview(prodEnv.apiBaseUrl)).toBe('https://api.example.invalid/api/v1');

    // Reject HTTP in staging & production without silently upgrading
    expect(() =>
      validateAndNormalizeApiBaseUrl('http://staging.example.invalid/api/v1', 'staging'),
    ).toThrow(/https:\/\//i);
    expect(() =>
      validateAndNormalizeApiBaseUrl('http://api.example.invalid/api/v1', 'production'),
    ).toThrow(/https:\/\//i);

    // Reject missing staging/production URL
    delete process.env.EXPO_PUBLIC_API_BASE_URL;
    expect(() => resolveMobileEnv()).toThrow(/EXPO_PUBLIC_API_BASE_URL/);
    process.env.EXPO_PUBLIC_APP_ENV = 'staging';
    expect(() => resolveMobileEnv()).toThrow(/EXPO_PUBLIC_API_BASE_URL/);

    // Reject malformed, unsupported protocol, query/fragment, and embedded credentials
    expect(() => validateAndNormalizeApiBaseUrl('not-a-valid-url', 'development')).toThrow(
      /valid absolute URL/i,
    );
    expect(() => validateAndNormalizeApiBaseUrl('ftp://example.invalid/api/v1', 'development')).toThrow(
      /http:\/\/ or https:\/\//i,
    );
    expect(() =>
      validateAndNormalizeApiBaseUrl('https://user:secret@example.invalid/api/v1', 'production'),
    ).toThrow(/credentials/i);
    expect(() =>
      validateAndNormalizeApiBaseUrl('https://example.invalid/api/v1?debug=1', 'production'),
    ).toThrow(/query parameters/i);
  });

  it('3. AUD-01: Classifies CanceledError, ERR_CANCELED, and AbortSignal cancellations cleanly without misclassifying as network failure', async () => {
    const canceledViaClass = parseAxiosError(new CanceledError('Aborted by caller'));
    expect(canceledViaClass.kind).toBe('cancelled');
    expect(canceledViaClass.code).toBe('REQUEST_CANCELLED');
    expect(canceledViaClass.message).not.toContain('Unable to reach Revotek server');
    expect(getDisplayErrorInfo(canceledViaClass).retryable).toBe(false);

    const canceledViaCode = parseAxiosError(new AxiosError('Cancelled', 'ERR_CANCELED'));
    expect(canceledViaCode.kind).toBe('cancelled');
    expect(getDisplayErrorInfo(canceledViaCode).retryable).toBe(false);

    // Real AbortController cancellation via Axios client
    const client = createApiHttpClient();
    client.defaults.adapter = (config) =>
      new Promise((_resolve, reject) => {
        if (config.signal?.aborted) {
          reject(new CanceledError('Aborted'));
          return;
        }
        config.signal?.addEventListener?.('abort', () => {
          reject(new CanceledError('Aborted'));
        });
      });

    const controller = new AbortController();
    controller.abort();
    await expect(client.get('/health', { signal: controller.signal })).rejects.toMatchObject({
      kind: 'cancelled',
      code: 'REQUEST_CANCELLED',
      statusCode: null,
    });

    // Preserve genuine network failures, timeouts, and HTTP error mappings
    const makeHttpError = (
      status: number,
      data?: Record<string, unknown>,
      code?: string,
    ): AxiosError =>
      new AxiosError(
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
    expect(getDisplayErrorInfo(timeoutErr).retryable).toBe(true);

    const netErr = parseAxiosError(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(netErr.kind).toBe('network_error');
    expect(getDisplayErrorInfo(netErr).retryable).toBe(true);
  });

  it('4. AUD-02: Token provider trims whitespace tokens, rejects safely on provider failures, clears cleanly, and isolates per-request headers', async () => {
    const client = createApiHttpClient();
    const seenAuthHeaders: Array<unknown> = [];

    client.defaults.adapter = async (config) => {
      seenAuthHeaders.push(config.headers.get('Authorization') ?? null);
      return {
        data: { success: true, data: { ok: true }, meta: { requestId: 'srv-1' } },
        status: 200,
        statusText: 'OK',
        headers: new AxiosHeaders(),
        config,
      };
    };

    // Valid token with surrounding whitespace -> trimmed Bearer header
    setAccessTokenProvider(async () => '  preview-token-123 \n ');
    await client.get('/ping');
    expect(seenAuthHeaders[0]).toBe('Bearer preview-token-123');
    expect(client.defaults.headers.common['Authorization']).toBeUndefined();

    // Null, empty string, and whitespace-only -> no Authorization header
    setAccessTokenProvider(async () => null);
    await client.get('/ping');
    setAccessTokenProvider(async () => '');
    await client.get('/ping');
    setAccessTokenProvider(async () => '   \t\n ');
    await client.get('/ping');
    expect(seenAuthHeaders.slice(1, 4)).toEqual([null, null, null]);

    // Provider replacement isolates subsequent calls cleanly
    setAccessTokenProvider(async () => 'replacement-token-456');
    await client.get('/ping');
    expect(seenAuthHeaders[4]).toBe('Bearer replacement-token-456');

    // Explicit per-request Authorization header is preserved cleanly
    await client.get('/ping', {
      headers: { Authorization: 'Bearer explicit-override-token' },
    });
    expect(seenAuthHeaders[5]).toBe('Bearer explicit-override-token');

    // Clearing provider stops token injection cleanly
    const oldProviderSpy = vi.fn(async () => 'should-not-be-called');
    setAccessTokenProvider(oldProviderSpy);
    setAccessTokenProvider(null);
    await client.get('/ping');
    expect(oldProviderSpy).not.toHaveBeenCalled();
    expect(seenAuthHeaders[6]).toBeNull();

    // Provider synchronous throw & async rejection map to typed ApiClientError without raw leak
    setAccessTokenProvider(() => {
      throw new Error('internal keystore exception secret-leak');
    });
    const syncReject = await client.get('/ping').catch((err: unknown) => err);
    expect(syncReject).toBeInstanceOf(ApiClientError);
    expect((syncReject as ApiClientError).code).toBe('TOKEN_PROVIDER_ERROR');
    expect((syncReject as ApiClientError).kind).toBe('unauthorized');
    expect((syncReject as ApiClientError).message).not.toContain('secret-leak');

    setAccessTokenProvider(async () => {
      throw new Error('async keystore failure secret-leak-2');
    });
    const asyncReject = await client.get('/ping').catch((err: unknown) => err);
    expect(asyncReject).toBeInstanceOf(ApiClientError);
    expect((asyncReject as ApiClientError).code).toBe('TOKEN_PROVIDER_ERROR');
    expect((asyncReject as ApiClientError).message).not.toContain('secret-leak-2');
  });

  it('5. SecureStorage adapter supports set/get/delete cleanly and fails safely on native storage errors', async () => {
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.accessToken, 'tok-abc')).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBe('tok-abc');
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken)).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();

    mockState.platformOs = 'web';
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.refreshToken, 'rt-web')).toBe(true);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.refreshToken)).toBe('rt-web');
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.refreshToken)).toBe(true);

    mockState.platformOs = 'android';
    mockState.throwOnSecureStore = true;
    expect(await secureStorage.setItem(SECURE_STORAGE_KEYS.accessToken, 'tok-fail')).toBe(false);
    expect(await secureStorage.getItem(SECURE_STORAGE_KEYS.accessToken)).toBeNull();
    expect(await secureStorage.deleteItem(SECURE_STORAGE_KEYS.accessToken)).toBe(false);
  });

  it('6. AUD-03: Settings screen handles invalid env safely, ErrorBoundary catches render failures cleanly, and QueryClient skips 4xx retries', () => {
    // 1. Invalid production configuration via getMobileEnvSafe() & SettingsScreen render
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.EXPO_PUBLIC_API_BASE_URL = 'http://insecure.example.invalid/api/v1';
    resetMobileEnvCache();

    const safeResult = getMobileEnvSafe();
    expect(safeResult.ok).toBe(false);

    const settingsMarkup = renderToStaticMarkup(
      React.createElement(ThemeProvider, {
        initialMode: 'light',
        children: React.createElement(SettingsScreen),
      }),
    );
    expect(settingsMarkup).toContain('Settings');
    expect(settingsMarkup).toContain('Configuration Required');
    expect(settingsMarkup).toContain('https://');

    // 2. AppErrorBoundary static getDerivedStateFromError & fallback render without raw stack trace
    expect(AppErrorBoundary.getDerivedStateFromError()).toEqual({ hasError: true });

    const boundaryInstance = new AppErrorBoundary({
      children: React.createElement('div', null, 'Safe child'),
    });
    expect(boundaryInstance.state.hasError).toBe(false);
    boundaryInstance.state = AppErrorBoundary.getDerivedStateFromError();
    const fallbackElement = boundaryInstance.render();
    const fallbackHtml = renderToStaticMarkup(
      React.createElement(ThemeProvider, {
        initialMode: 'light',
        children: fallbackElement as ReactNode,
      }),
    );
    expect(fallbackHtml).toContain('Something Went Wrong');
    expect(fallbackHtml).toContain('Reload App View');
    expect(fallbackHtml).not.toContain('Error:');

    // 3. QueryClient skips 4xx retries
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
  });
});
