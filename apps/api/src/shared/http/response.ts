import type { Request, Response } from 'express';
import type { ApiErrorDetail, ApiErrorResponse, ApiSuccessResponse, PaginationMeta } from '@revotek/shared';
import { getRequestId } from './request-context.js';

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  statusCode = 200,
  pagination?: PaginationMeta,
): Response<ApiSuccessResponse<T>> {
  const payload: ApiSuccessResponse<T> = {
    success: true,
    data,
    meta: {
      requestId: getRequestId(req),
      ...(pagination ? { pagination } : {}),
    },
  };
  return res.status(statusCode).json(payload);
}

export function sendError(
  req: Request,
  res: Response,
  options: {
    statusCode: number;
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  },
): Response<ApiErrorResponse> {
  const payload: ApiErrorResponse = {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details ? { details: options.details } : {}),
    },
    meta: {
      requestId: getRequestId(req),
    },
  };
  return res.status(options.statusCode).json(payload);
}
