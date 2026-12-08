import type { NextFunction, Request, Response } from 'express';
import { dashboardFilterQuerySchema } from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { dashboardService } from './dashboard.service.js';

export async function dashboardOverviewController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const query = dashboardFilterQuerySchema.parse(req.query);
    const data = await dashboardService.getOverview(query, auth);
    sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
}

export async function dashboardMyController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const data = await dashboardService.getMyHomeDashboard(auth);
    sendSuccess(req, res, data);
  } catch (err) {
    next(err);
  }
}
