import type { NextFunction, Request, Response } from 'express';
import {
  archiveCustomerSchema,
  changeCustomerStatusSchema,
  convertLeadOptionsSchema,
  createCustomerAddressSchema,
  createCustomerContactSchema,
  createCustomerDocumentSchema,
  createCustomerSchema,
  createElevatorSchema,
  createServiceHistorySchema,
  createSiteSchema,
  customerBulkOperationSchema,
  customerDashboardQuerySchema,
  customerReportQuerySchema,
  customerSettingsSchema,
  listCustomerSubResourceQuerySchema,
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
const contactIdSchema = z.object({ contactId: z.string().uuid('Invalid contact ID') });
const siteIdSchema = z.object({ siteId: z.string().uuid('Invalid site ID') });
const elevatorIdSchema = z.object({ elevatorId: z.string().uuid('Invalid elevator ID') });
const docIdSchema = z.object({ docId: z.string().uuid('Invalid document ID') });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
    auth,
  };
}

export async function getCustomerDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = customerDashboardQuerySchema.parse(req.query);
    sendSuccess(req, res, await customersService.getDashboard(query, auth));
  } catch (err) {
    next(err);
  }
}

export async function getCustomerReportsController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = customerReportQuerySchema.parse(req.query);
    sendSuccess(req, res, await customersService.generateReport(query, auth));
  } catch (err) {
    next(err);
  }
}

export async function getCustomerSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await customersService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateCustomerSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = customerSettingsSchema.parse(req.body);
    sendSuccess(req, res, await customersService.updateSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listCustomersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listCustomersQuerySchema.parse(req.query);
    const result = await customersService.listCustomers(query, getAuthContext(req) ?? undefined);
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

export async function changeCustomerStatusController(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    const input = changeCustomerStatusSchema.parse(req.body);
    sendSuccess(req, res, await customersService.changeStatus(customerId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveCustomerController(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    const input = archiveCustomerSchema.parse(req.body);
    sendSuccess(req, res, await customersService.archiveCustomer(customerId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function restoreCustomerController(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.restoreCustomer(customerId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function bulkCustomersController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = customerBulkOperationSchema.parse(req.body);
    sendSuccess(req, res, await customersService.executeBulkOperation(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function convertLeadController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = leadIdSchema.parse(req.params);
    const options =
      req.body && Object.keys(req.body).length > 0 ? convertLeadOptionsSchema.parse(req.body) : undefined;
    sendSuccess(req, res, await customersService.convertLead(leadId, getActorMeta(req), options), 201);
  } catch (err) {
    next(err);
  }
}

export async function getCustomer360Controller(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    sendSuccess(
      req,
      res,
      await customersService.getCustomer360Profile(customerId, getAuthContext(req) ?? undefined),
    );
  } catch (err) {
    next(err);
  }
}

export async function listAddressesController(req: Request, res: Response, next: NextFunction) {
  try {
    const { customerId } = customerIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.listAddresses(customerId, getAuthContext(req) ?? undefined));
  } catch (err) {
    next(err);
  }
}

export async function createAddressController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCustomerAddressSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createAddress(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listContactsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listCustomerSubResourceQuerySchema.partial().parse(req.query);
    const result = await customersService.listContacts(query, getAuthContext(req) ?? undefined);
    sendSuccess(req, res, result.items, 200, result.pagination);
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

export async function setPrimaryContactController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contactId } = contactIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.setPrimaryContact(contactId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveContactController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contactId } = contactIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.archiveContact(contactId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listSitesController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listCustomerSubResourceQuerySchema.partial().parse(req.query);
    const result = await customersService.listSites(query, getAuthContext(req) ?? undefined);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getSiteDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { siteId } = siteIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.getSiteDetail(siteId, getAuthContext(req) ?? undefined));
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

export async function archiveSiteController(req: Request, res: Response, next: NextFunction) {
  try {
    const { siteId } = siteIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.archiveSite(siteId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function restoreSiteController(req: Request, res: Response, next: NextFunction) {
  try {
    const { siteId } = siteIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.restoreSite(siteId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listElevatorsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listCustomerSubResourceQuerySchema.partial().parse(req.query);
    const result = await customersService.listElevators(query, getAuthContext(req) ?? undefined);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getElevatorDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { elevatorId } = elevatorIdSchema.parse(req.params);
    sendSuccess(
      req,
      res,
      await customersService.getElevatorDetail(elevatorId, getAuthContext(req) ?? undefined),
    );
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
    const query = listCustomerSubResourceQuerySchema.partial().parse(req.query);
    const result = await customersService.listServiceHistory(query, getAuthContext(req) ?? undefined);
    sendSuccess(req, res, result.items, 200, result.pagination);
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

export async function listCustomerDocumentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = listCustomerSubResourceQuerySchema.parse(req.query);
    const result = await customersService.listDocuments(query, auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createCustomerDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCustomerDocumentSchema.parse(req.body);
    sendSuccess(req, res, await customersService.createDocument(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function archiveCustomerDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { docId } = docIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.archiveDocument(docId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getCustomerDocumentDownloadUrlController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const { docId } = docIdSchema.parse(req.params);
    sendSuccess(req, res, await customersService.getDocumentDownloadUrl(docId, auth, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listCustomerActivityController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = listCustomerSubResourceQuerySchema.parse(req.query);
    const result = await customersService.listActivityLogs(query, auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}
