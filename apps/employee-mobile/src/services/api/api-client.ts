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
import { parseAxiosError } from '@/services/api/api-errors';
import type {
  ApiRequestOptions,
  ApiSuccessResponse,
} from '@/services/api/api-types';

export type AccessTokenProvider = () => Promise<string | null> | string | null;

let registeredTokenProvider: AccessTokenProvider | null = null;

/**
 * Registers the Phase 3B Bearer token provider without embedding auth flows in Phase 3A.
 */
export function setAccessTokenProvider(
  provider: AccessTokenProvider | null,
): void {
  registeredTokenProvider = provider;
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
        const token = await registeredTokenProvider();
        if (token) {
          config.headers.set('Authorization', `Bearer ${token}`);
        }
      }
      return config;
    },
  );

  instance.interceptors.response.use(
    (response) => response,
    (error: unknown) => Promise.reject(parseAxiosError(error)),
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
