import type { NextFunction, Request, Response } from 'express';
import {
  createFollowUpSchema,
  createLeadSchema,
  createLeadSourceSchema,
  listLeadsQuerySchema,
  updateLeadStageSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { crmService } from './crm.service.js';

const leadIdSchema = z.object({ leadId: z.string().uuid('Invalid lead ID') });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listLeadSourcesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await crmService.listLeadSources());
  } catch (err) {
    next(err);
  }
}

export async function createLeadSourceController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createLeadSourceSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createLeadSource(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listLeadsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listLeadsQuerySchema.parse(req.query);
    const result = await crmService.listLeads(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createLeadController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createLeadSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createLead(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateLeadStageController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = leadIdSchema.parse(req.params);
    const input = updateLeadStageSchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateLeadStage(leadId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listFollowUpsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await crmService.listFollowUps());
  } catch (err) {
    next(err);
  }
}

export async function createFollowUpController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createFollowUpSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createFollowUp(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
