import type { NextFunction, Request, Response } from 'express';
import {
  createAmcContractSchema,
  listAmcContractsQuerySchema,
  renewAmcContractSchema,
  updateAmcVisitSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { amcService } from './amc.service.js';

const uuidParam = (field: string) => z.object({ [field]: z.string().uuid(`Invalid ${field}`) });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listAmcContractsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listAmcContractsQuerySchema.parse(req.query);
    const result = await amcService.listContracts(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createAmcContractSchema.parse(req.body);
    sendSuccess(req, res, await amcService.createContract(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function renewAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = renewAmcContractSchema.parse(req.body);
    sendSuccess(req, res, await amcService.renewContract(contractId!, input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listAmcVisitsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await amcService.listVisits());
  } catch (err) {
    next(err);
  }
}

export async function updateAmcVisitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { visitId } = uuidParam('visitId').parse(req.params);
    const input = updateAmcVisitSchema.parse(req.body);
    sendSuccess(req, res, await amcService.updateVisit(visitId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
