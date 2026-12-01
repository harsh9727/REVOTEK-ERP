import axios, { AxiosError } from 'axios';
import type { ApiErrorResponse, ApiSuccessResponse } from '@revotek/shared';
import { clientEnv } from '@/config/env';

let activeCsrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  activeCsrfToken = token;
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly requestId?: string;

  constructor(options: {
    message: string;
    statusCode: number;
    code: string;
    requestId?: string;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.requestId = options.requestId;
  }
}

export const apiClient = axios.create({
  baseURL: clientEnv.VITE_API_BASE_URL,
  withCredentials: true,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const method = config.method?.toUpperCase() ?? 'GET';
  if (activeCsrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    config.headers.set('X-CSRF-Token', activeCsrfToken);
  }
  return config;
});

export function extractApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (error instanceof AxiosError) {
    const payload = error.response?.data as ApiErrorResponse | undefined;
    if (payload && payload.success === false && payload.error) {
      return new ApiClientError({
        message: payload.error.message,
        statusCode: error.response?.status ?? 500,
        code: payload.error.code,
        requestId: payload.meta?.requestId,
      });
    }

    return new ApiClientError({
      message: error.message || 'Unable to connect to the ERP API server.',
      statusCode: error.response?.status ?? 0,
      code: 'NETWORK_ERROR',
    });
  }

  return new ApiClientError({
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    statusCode: 0,
    code: 'UNKNOWN_ERROR',
  });
}

export async function apiGet<T>(
  url: string,
  params?: Record<string, string | number | boolean | undefined>,
  config?: { signal?: AbortSignal },
): Promise<ApiSuccessResponse<T>> {
  try {
    const response = await apiClient.get<ApiSuccessResponse<T>>(url, {
      params,
      signal: config?.signal,
    });
    return response.data;
  } catch (error) {
    throw extractApiError(error);
  }
}

export async function apiPost<TResponse, TBody = unknown>(
  url: string,
  body?: TBody,
): Promise<ApiSuccessResponse<TResponse>> {
  try {
    const response = await apiClient.post<ApiSuccessResponse<TResponse>>(url, body);
    return response.data;
  } catch (error) {
    throw extractApiError(error);
  }
}

export async function apiPatch<TResponse, TBody = unknown>(
  url: string,
  body: TBody,
): Promise<ApiSuccessResponse<TResponse>> {
  try {
    const response = await apiClient.patch<ApiSuccessResponse<TResponse>>(url, body);
    return response.data;
  } catch (error) {
    throw extractApiError(error);
  }
}

export async function apiDelete<TResponse = { deleted?: boolean }>(
  url: string,
): Promise<ApiSuccessResponse<TResponse>> {
  try {
    const response = await apiClient.delete<ApiSuccessResponse<TResponse>>(url);
    return response.data;
  } catch (error) {
    throw extractApiError(error);
  }
}

export async function apiGetBlob(
  url: string,
): Promise<{ blob: Blob; filename?: string; contentType?: string }> {
  try {
    const response = await apiClient.get<Blob>(url, { responseType: 'blob' });
    const disposition = String(response.headers['content-disposition'] ?? '');
    const match = disposition.match(/filename="?([^"]+)"?/i);
    return {
      blob: response.data,
      filename: match?.[1],
      contentType: String(response.headers['content-type'] ?? ''),
    };
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'response' in error &&
      (error as { response?: { data?: unknown } }).response?.data instanceof Blob
    ) {
      try {
        const text = await (error as { response: { data: Blob } }).response.data.text();
        const parsed = JSON.parse(text) as { error?: { message?: string }; message?: string };
        const msg = parsed?.error?.message ?? parsed?.message;
        if (msg) {
          throw new Error(msg);
        }
      } catch (inner) {
        if (inner instanceof Error && inner.message && inner.message !== '[object Object]') {
          throw inner;
        }
      }
    }
    throw extractApiError(error);
  }
}

export async function apiPut<TResponse, TBody = unknown>(
  url: string,
  body: TBody,
): Promise<ApiSuccessResponse<TResponse>> {
  try {
    const response = await apiClient.put<ApiSuccessResponse<TResponse>>(url, body);
    return response.data;
  } catch (error) {
    throw extractApiError(error);
  }
}
