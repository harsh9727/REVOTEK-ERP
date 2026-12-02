import type { NextFunction, Request, Response } from 'express';
import {
  assignLeadSchema,
  createAmcOpportunitySchema,
  createCrmCommunicationSchema,
  createCrmSiteVisitSchema,
  createCrmTaskLinkSchema,
  createEnquirySchema,
  createFollowUpSchema,
  createLeadSchema,
  createLeadSourceSchema,
  createOpportunitySchema,
  createServiceCatalogueSchema,
  crmDashboardQuerySchema,
  crmReportQuerySchema,
  crmSettingsSchema,
  listLeadsQuerySchema,
  updateAmcOpportunitySchema,
  updateCrmSiteVisitSchema,
  updateEnquirySchema,
  updateFollowUpSchema,
  updateLeadStageSchema,
  updateOpportunitySchema,
  updateOpportunityStageSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { crmService } from './crm.service.js';

const uuidParam = (name: string) => z.object({ [name]: z.string().uuid(`Invalid ${name}`) });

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

export async function getCrmDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = crmDashboardQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.getDashboard(query, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function listLeadSourcesController(_req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(_req, res, await crmService.listLeadSources());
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
    const meta = getActorMeta(req);
    const result = await crmService.listLeads(query, meta.auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getLeadDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = uuidParam('leadId').parse(req.params);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.getLeadDetail(leadId!, meta.auth));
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

export async function assignLeadController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = uuidParam('leadId').parse(req.params);
    const input = assignLeadSchema.parse(req.body);
    sendSuccess(req, res, await crmService.assignLead(leadId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateLeadStageController(req: Request, res: Response, next: NextFunction) {
  try {
    const { leadId } = uuidParam('leadId').parse(req.params);
    const input = updateLeadStageSchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateLeadStage(leadId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listEnquiriesController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        leadId: z.string().uuid().optional(),
        customerId: z.string().uuid().optional(),
        stage: z.string().optional(),
      })
      .parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listEnquiries(q, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createEnquiryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createEnquirySchema.parse(req.body);
    sendSuccess(req, res, await crmService.createEnquiry(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateEnquiryController(req: Request, res: Response, next: NextFunction) {
  try {
    const { enquiryId } = uuidParam('enquiryId').parse(req.params);
    const input = updateEnquirySchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateEnquiry(enquiryId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listOpportunitiesController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        leadId: z.string().uuid().optional(),
        customerId: z.string().uuid().optional(),
        stage: z.string().optional(),
      })
      .parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listOpportunities(q, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createOpportunityController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createOpportunitySchema.parse(req.body);
    sendSuccess(req, res, await crmService.createOpportunity(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateOpportunityController(req: Request, res: Response, next: NextFunction) {
  try {
    const { opportunityId } = uuidParam('opportunityId').parse(req.params);
    const input = updateOpportunitySchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateOpportunity(opportunityId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateOpportunityStageController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { opportunityId } = uuidParam('opportunityId').parse(req.params);
    const input = updateOpportunityStageSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await crmService.updateOpportunityStage(opportunityId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listFollowUpsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        leadId: z.string().uuid().optional(),
        customerId: z.string().uuid().optional(),
        bucket: z.enum(['all', 'today', 'upcoming', 'overdue']).optional(),
        status: z.string().optional(),
      })
      .parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listFollowUps(q, meta.auth));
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

export async function updateFollowUpController(req: Request, res: Response, next: NextFunction) {
  try {
    const { followUpId } = uuidParam('followUpId').parse(req.params);
    const input = updateFollowUpSchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateFollowUp(followUpId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listSiteVisitsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        leadId: z.string().uuid().optional(),
        customerId: z.string().uuid().optional(),
        status: z.string().optional(),
      })
      .parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listSiteVisits(q, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createSiteVisitController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCrmSiteVisitSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createSiteVisit(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateSiteVisitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { visitId } = uuidParam('visitId').parse(req.params);
    const input = updateCrmSiteVisitSchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateSiteVisit(visitId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listCommunicationsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        leadId: z.string().uuid().optional(),
        customerId: z.string().uuid().optional(),
      })
      .parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listCommunications(q, meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createCommunicationController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCrmCommunicationSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createCommunication(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listServiceCatalogueController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await crmService.listServiceCatalogue());
  } catch (err) {
    next(err);
  }
}

export async function createServiceCatalogueController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createServiceCatalogueSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await crmService.createServiceCatalogueItem(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listAmcOpportunitiesController(req: Request, res: Response, next: NextFunction) {
  try {
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.listAmcOpportunities(meta.auth));
  } catch (err) {
    next(err);
  }
}

export async function createAmcOpportunityController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createAmcOpportunitySchema.parse(req.body);
    sendSuccess(req, res, await crmService.createAmcOpportunity(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateAmcOpportunityController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { amcOppId } = uuidParam('amcOppId').parse(req.params);
    const input = updateAmcOpportunitySchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await crmService.updateAmcOpportunity(amcOppId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function syncAmcRenewalsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await crmService.syncUpcomingAmcRenewals(getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function createCrmTaskLinkController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createCrmTaskLinkSchema.parse(req.body);
    sendSuccess(req, res, await crmService.createLinkedTask(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getCrmSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await crmService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateCrmSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = crmSettingsSchema.parse(req.body);
    sendSuccess(req, res, await crmService.updateSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getCrmReportsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = crmReportQuerySchema.parse(req.query);
    const meta = getActorMeta(req);
    sendSuccess(req, res, await crmService.generateReport(query, meta.auth));
  } catch (err) {
    next(err);
  }
}
