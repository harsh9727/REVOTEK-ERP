import type { Request, Response } from 'express';
import { sendError } from '../shared/http/response.js';

export function notFoundHandler(req: Request, res: Response): void {
  sendError(req, res, {
    statusCode: 404,
    code: 'ROUTE_NOT_FOUND',
    message: `Route ${req.method} ${req.originalUrl} not found.`,
  });
}
