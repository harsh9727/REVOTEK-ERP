import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { getMobileEnv } from '@/config/env';
import {
  API_DEFAULT_TIMEOUT_MS,
  createRequestId,
  getDefaultApiHeaders,
} from '@/services/api/api-config';
import { ApiClientError, parseAxiosError } from '@/services/api/api-errors';
import type {
  ApiRequestOptions,
  ApiSuccessResponse,
} from '@/services/api/api-types';

export type AccessTokenProvider = () => Promise<string | null> | string | null;
export type RefreshSessionHandler = () => Promise<string | null>;
export type SessionInvalidatedHandler = () => Promise<void> | void;

export interface AuthInterceptorHandlers {
  getAccessToken: AccessTokenProvider;
  onRefreshSession: RefreshSessionHandler;
  onSessionInvalidated?: SessionInvalidatedHandler;
}

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

const AUTH_NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/logout-all',
  '/auth/forgot-password',
  '/auth/resend-reset-otp',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
] as const;

let registeredTokenProvider: AccessTokenProvider | null = null;
let registeredRefreshHandler: RefreshSessionHandler | null = null;
let registeredInvalidatedHandler: SessionInvalidatedHandler | null = null;
let activeRefreshPromise: Promise<string> | null = null;

/**
 * Registers the Bearer token provider used on outbound API requests.
 */
export function setAccessTokenProvider(
  provider: AccessTokenProvider | null,
): void {
  registeredTokenProvider = provider;
}

/**
 * Registers full authentication + single-flight refresh handlers on the shared Axios client.
 */
export function setAuthInterceptorHandlers(
  handlers: AuthInterceptorHandlers | null,
): void {
  if (!handlers) {
    registeredTokenProvider = null;
    registeredRefreshHandler = null;
    registeredInvalidatedHandler = null;
    activeRefreshPromise = null;
    return;
  }
  registeredTokenProvider = handlers.getAccessToken;
  registeredRefreshHandler = handlers.onRefreshSession;
  registeredInvalidatedHandler = handlers.onSessionInvalidated ?? null;
}

export function isAuthRefreshExcludedPath(url: string | undefined): boolean {
  if (!url) {
    return false;
  }
  const pathOnly =
    url.split('?')[0]?.trim().toLowerCase().replace(/\/+$/, '') ?? '';
  return AUTH_NO_REFRESH_PATHS.some(
    (excluded) => pathOnly === excluded || pathOnly.endsWith(excluded),
  );
}

async function runSingleFlightRefresh(): Promise<string> {
  if (!activeRefreshPromise) {
    const refreshHandler = registeredRefreshHandler;
    if (!refreshHandler) {
      throw new ApiClientError({
        message: 'Your session has expired. Please sign in again.',
        code: 'REFRESH_NOT_CONFIGURED',
        kind: 'unauthorized',
        statusCode: 401,
      });
    }

    activeRefreshPromise = (async () => {
      try {
        const nextToken = await refreshHandler();
        const normalized = typeof nextToken === 'string' ? nextToken.trim() : '';
        if (!normalized) {
          throw new ApiClientError({
            message: 'Your session has expired. Please sign in again.',
            code: 'SESSION_EXPIRED',
            kind: 'unauthorized',
            statusCode: 401,
          });
        }
        return normalized;
      } catch (err) {
        const normalizedRefreshError = parseAxiosError(err);
        if (
          (normalizedRefreshError.kind === 'unauthorized' ||
            normalizedRefreshError.kind === 'forbidden') &&
          registeredInvalidatedHandler
        ) {
          await Promise.resolve(registeredInvalidatedHandler()).catch(() => {});
        }
        throw normalizedRefreshError;
      } finally {
        activeRefreshPromise = null;
      }
    })();
  }

  return activeRefreshPromise;
}

function toAxiosConfig(options?: ApiRequestOptions): AxiosRequestConfig {
  if (!options) {
    return {};
  }
  return {
    headers: options.headers,
    params: options.params,
    timeout: options.timeoutMs,
    signal: options.signal,
  };
}

export function createApiHttpClient(): AxiosInstance {
  const env = getMobileEnv();
  const instance = axios.create({
    baseURL: env.apiBaseUrl,
    timeout: API_DEFAULT_TIMEOUT_MS,
    headers: getDefaultApiHeaders(),
  });

  instance.interceptors.request.use(
    async (config: InternalAxiosRequestConfig) => {
      config.headers.set('X-Request-Id', createRequestId());

      if (registeredTokenProvider && !config.headers.has('Authorization')) {
        let rawToken: string | null;
        try {
          rawToken = await registeredTokenProvider();
        } catch {
          return Promise.reject(
            new ApiClientError({
              message: 'Unable to read session credentials safely. Please sign in again.',
              code: 'TOKEN_PROVIDER_ERROR',
              kind: 'unauthorized',
              statusCode: null,
            }),
          );
        }

        const normalizedToken = typeof rawToken === 'string' ? rawToken.trim() : '';
        if (normalizedToken.length > 0) {
          config.headers.set('Authorization', `Bearer ${normalizedToken}`);
        }
      }
      return config;
    },
  );

  instance.interceptors.response.use(
    (response) => response,
    async (error: unknown) => {
      if (
        axios.isCancel(error) ||
        (axios.isAxiosError(error) && error.code === 'ERR_CANCELED')
      ) {
        return Promise.reject(parseAxiosError(error));
      }

      if (!axios.isAxiosError(error) || error.response?.status !== 401) {
        return Promise.reject(parseAxiosError(error));
      }

      const originalRequest = error.config as RetriableRequestConfig | undefined;
      if (
        !originalRequest ||
        originalRequest._retried ||
        originalRequest.signal?.aborted ||
        isAuthRefreshExcludedPath(originalRequest.url) ||
        !registeredRefreshHandler
      ) {
        return Promise.reject(parseAxiosError(error));
      }

      originalRequest._retried = true;

      try {
        const refreshedAccessToken = await runSingleFlightRefresh();
        if (originalRequest.signal?.aborted) {
          return Promise.reject(
            new ApiClientError({
              message: 'The request was cancelled.',
              code: 'REQUEST_CANCELLED',
              kind: 'cancelled',
              statusCode: null,
            }),
          );
        }

        // Explicitly overwrite any stale Authorization header before replaying once.
        originalRequest.headers.set(
          'Authorization',
          `Bearer ${refreshedAccessToken}`,
        );
        return instance.request(originalRequest);
      } catch (refreshError) {
        return Promise.reject(parseAxiosError(refreshError));
      }
    },
  );

  return instance;
}

let sharedClient: AxiosInstance | null = null;

export function getApiHttpClient(): AxiosInstance {
  if (!sharedClient) {
    sharedClient = createApiHttpClient();
  }
  return sharedClient;
}

export function resetApiHttpClient(): void {
  sharedClient = null;
  activeRefreshPromise = null;
}

export const apiClient = {
  async get<TResponse>(
    path: string,
    options?: ApiRequestOptions,
  ): Promise<ApiSuccessResponse<TResponse>> {
    const res = await getApiHttpClient().get<ApiSuccessResponse<TResponse>>(
      path,
      toAxiosConfig(options),
    );
    return res.data;
  },

  async post<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: ApiRequestOptions,
  ): Promise<ApiSuccessResponse<TResponse>> {
    const res = await getApiHttpClient().post<ApiSuccessResponse<TResponse>>(
      path,
      body,
      toAxiosConfig(options),
    );
    return res.data;
  },

  async put<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: ApiRequestOptions,
  ): Promise<ApiSuccessResponse<TResponse>> {
    const res = await getApiHttpClient().put<ApiSuccessResponse<TResponse>>(
      path,
      body,
      toAxiosConfig(options),
    );
    return res.data;
  },

  async patch<TResponse, TBody = unknown>(
    path: string,
    body?: TBody,
    options?: ApiRequestOptions,
  ): Promise<ApiSuccessResponse<TResponse>> {
    const res = await getApiHttpClient().patch<ApiSuccessResponse<TResponse>>(
      path,
      body,
      toAxiosConfig(options),
    );
    return res.data;
  },

  async delete<TResponse>(
    path: string,
    options?: ApiRequestOptions,
  ): Promise<ApiSuccessResponse<TResponse>> {
    const res = await getApiHttpClient().delete<ApiSuccessResponse<TResponse>>(
      path,
      toAxiosConfig(options),
    );
    return res.data;
  },
};
