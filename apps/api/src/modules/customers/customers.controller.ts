import type { NextFunction, Request, Response } from 'express';
import {
  convertLeadOptionsSchema,
  createCustomerContactSchema,
  createCustomerSchema,
  createElevatorSchema,
  createServiceHistorySchema,
  createSiteSchema,
  listCustomersQuerySchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { customersService } from './customers.service.js';

const leadIdSchema = z.object({ leadId: z.string().uuid('Invalid lead ID') });
const customerIdSchema = z.object({ customerId: z.string().uuid('Invalid customer ID') });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listCustomersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listCustomersQuerySchema.parse(req.query);
    const result = await customersService.listCustomers(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createCustomerController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCustomerSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createCustomer(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function convertLeadController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = leadIdSchema.parse(req.params);
    const options =
      req.body && Object.keys(req.body).length > 0 ? convertLeadOptionsSchema.parse(req.body) : undefined;
    sendSuccess(
      req,
      res,
      await customersService.convertLead(leadId, getActorMeta(req), options),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function getCustomer360Controller(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.getCustomer360Profile(customerId));
  } catch (err) {
    next(err);
  }
}

export async function listContactsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await customersService.listContacts());
  } catch (err) {
    next(err);
  }
}

export async function createContactController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCustomerContactSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createContact(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listSitesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await customersService.listSites());
  } catch (err) {
    next(err);
  }
}

export async function createSiteController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createSiteSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createSite(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listElevatorsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await customersService.listElevators());
  } catch (err) {
    next(err);
  }
}

export async function createElevatorController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createElevatorSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createElevator(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listServiceHistoryController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await customersService.listServiceHistory());
  } catch (err) {
    next(err);
  }
}

export async function createServiceHistoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createServiceHistorySchema.parse(req.body);
    sendSuccess(req, res, await customersService.createServiceHistory(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
