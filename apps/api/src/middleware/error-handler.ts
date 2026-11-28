import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors/app-error.js';
import { getRequestId } from '../shared/http/request-context.js';
import { sendError } from '../shared/http/response.js';
import { getLogger } from '../shared/logger/logger.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const logger = getLogger();
  const requestId = getRequestId(req);

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join('.') || undefined,
      message: issue.message,
    }));

    sendError(req, res, {
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      message: 'Please correct the highlighted fields.',
      details,
    });
    return;
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err, requestId }, err.message);
    } else {
      logger.warn({ code: err.code, requestId }, err.message);
    }

    sendError(req, res, {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    sendError(req, res, {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
    });
    return;
  }

  logger.error({ err, requestId }, 'Unhandled server error');

  sendError(req, res, {
    statusCode: 500,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected server error occurred.',
  });
}
