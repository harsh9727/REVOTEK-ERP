import axios from 'axios';
import type {
  ApiClientErrorInit,
  ApiErrorDetail,
  ApiErrorKind,
  ApiErrorResponse,
} from '@/services/api/api-types';

export class ApiClientError extends Error {
  readonly code: string;
  readonly kind: ApiErrorKind;
  readonly statusCode: number | null;
  readonly requestId: string | null;
  readonly details: ApiErrorDetail[];

  constructor(init: ApiClientErrorInit) {
    super(init.message);
    this.name = 'ApiClientError';
    this.code = init.code;
    this.kind = init.kind;
    this.statusCode = init.statusCode;
    this.requestId = init.requestId ?? null;
    this.details = init.details ?? [];
  }
}

export function mapStatusToErrorKind(statusCode: number | null): ApiErrorKind {
  switch (statusCode) {
    case 400:
      return 'bad_request';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 422:
      return 'validation';
    case 429:
      return 'rate_limited';
    default:
      if (statusCode !== null && statusCode >= 500) {
        return 'server_error';
      }
      return 'unknown';
  }
}

export function getSafeDefaultMessageForStatus(statusCode: number | null): string {
  switch (statusCode) {
    case 400:
      return 'The request could not be processed. Please review your input.';
    case 401:
      return 'Your session is invalid or has expired. Please sign in again.';
    case 403:
      return 'You do not have permission to perform this action.';
    case 404:
      return 'The requested record or resource was not found.';
    case 409:
      return 'This record was updated elsewhere or conflicts with existing data.';
    case 422:
      return 'Please check the highlighted validation errors and try again.';
    case 429:
      return 'Too many requests sent. Please wait a moment and try again.';
    default:
      if (statusCode !== null && statusCode >= 500) {
        return 'The server encountered an unexpected issue. Please try again shortly.';
      }
      return 'An unexpected error occurred while communicating with the server.';
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<ApiErrorResponse>;
  return (
    candidate.success === false &&
    Boolean(candidate.error) &&
    typeof candidate.error?.message === 'string' &&
    typeof candidate.error?.code === 'string'
  );
}

export function parseAxiosError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (!axios.isAxiosError(error)) {
    if (axios.isCancel(error)) {
      return new ApiClientError({
        message: 'The request was cancelled.',
        code: 'REQUEST_CANCELLED',
        kind: 'cancelled',
        statusCode: null,
      });
    }
    return new ApiClientError({
      message: 'An unexpected application error occurred.',
      code: 'UNKNOWN_CLIENT_ERROR',
      kind: 'unknown',
      statusCode: null,
    });
  }

  if (axios.isCancel(error) || error.code === 'ERR_CANCELED') {
    return new ApiClientError({
      message: 'The request was cancelled.',
      code: 'REQUEST_CANCELLED',
      kind: 'cancelled',
      statusCode: null,
    });
  }

  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return new ApiClientError({
      message: 'The request timed out. Please check your connection and try again.',
      code: 'REQUEST_TIMEOUT',
      kind: 'timeout',
      statusCode: null,
    });
  }

  if (!error.response) {
    return new ApiClientError({
      message: 'Unable to reach Revotek server. Please check your network connection.',
      code: 'NETWORK_ERROR',
      kind: 'network_error',
      statusCode: null,
    });
  }

  const statusCode = error.response.status;
  const body: unknown = error.response.data;
  const kind = mapStatusToErrorKind(statusCode);
  const headerRequestId =
    typeof error.response.headers?.['x-request-id'] === 'string'
      ? error.response.headers['x-request-id']
      : null;

  if (isApiErrorBody(body)) {
    // Strip verbose/internal messages on 5xx responses so employees never see stack traces or SQL errors
    const safeMessage =
      statusCode >= 500
        ? getSafeDefaultMessageForStatus(statusCode)
        : body.error.message || getSafeDefaultMessageForStatus(statusCode);

    return new ApiClientError({
      message: safeMessage,
      code: body.error.code,
      kind,
      statusCode,
      requestId: body.meta?.requestId ?? headerRequestId,
      details: body.error.details ?? [],
    });
  }

  return new ApiClientError({
    message: getSafeDefaultMessageForStatus(statusCode),
    code: `HTTP_${statusCode}`,
    kind,
    statusCode,
    requestId: headerRequestId,
  });
}
