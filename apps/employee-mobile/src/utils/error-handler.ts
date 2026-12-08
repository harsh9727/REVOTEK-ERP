import { ApiClientError, parseAxiosError } from '@/services/api/api-errors';

export interface DisplayErrorInfo {
  title: string;
  message: string;
  code: string;
  requestId: string | null;
  retryable: boolean;
}

export function getDisplayErrorInfo(error: unknown): DisplayErrorInfo {
  const normalized =
    error instanceof ApiClientError ? error : parseAxiosError(error);

  switch (normalized.kind) {
    case 'network_error':
      return {
        title: 'Connection Unavailable',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: true,
      };
    case 'timeout':
      return {
        title: 'Request Timed Out',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: true,
      };
    case 'cancelled':
      return {
        title: 'Request Cancelled',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: false,
      };
    case 'unauthorized':
      return {
        title: 'Authentication Required',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: false,
      };
    case 'forbidden':
      return {
        title: 'Access Restricted',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: false,
      };
    case 'rate_limited':
      return {
        title: 'Too Many Requests',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable: true,
      };
    default:
      return {
        title: 'Something Went Wrong',
        message: normalized.message,
        code: normalized.code,
        requestId: normalized.requestId,
        retryable:
          normalized.kind === 'server_error' || normalized.kind === 'unknown',
      };
  }
}
