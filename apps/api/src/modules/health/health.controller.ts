import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/http/response.js';
import { getHealthStatus } from './health.service.js';

export async function healthCheckController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const status = await getHealthStatus();
    const httpStatus = req.query.strict === 'true' && status.database.status !== 'connected' ? 503 : 200;
    sendSuccess(req, res, status, httpStatus);
  } catch (err) {
    next(err);
  }
}
