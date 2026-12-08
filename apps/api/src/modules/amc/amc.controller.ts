import type { NextFunction, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import {
  amcCalendarQuerySchema,
  amcRenewalFollowupSchema,
  amcReportQuerySchema,
  amcSettingsSchema,
  amendAmcContractSchema,
  assignAmcVisitSchema,
  checkAmcCoverageQuerySchema,
  createAmcBillingMilestoneSchema,
  createAmcContractSchema,
  createAmcPackageSchema,
  generateAmcBillingMilestoneInvoiceSchema,
  generateAmcVisitsSchema,
  listAmcBillingMilestonesQuerySchema,
  listAmcContractsQuerySchema,
  listAmcVisitsQuerySchema,
  renewAmcContractSchema,
  transitionAmcContractStatusSchema,
  updateAmcContractSchema,
  updateAmcPackageSchema,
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
    auth,
  };
}

export async function getAmcDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    sendSuccess(req, res, await amcService.getDashboard(auth));
  } catch (err) {
    next(err);
  }
}

export async function listAmcContractsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listAmcContractsQuerySchema.parse(req.query);
    const result = await amcService.listContracts(query, getAuthContext(req));
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getAmcContractDetailController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    sendSuccess(req, res, await amcService.getContractDetail(contractId!, getAuthContext(req)));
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

export async function updateAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = updateAmcContractSchema.parse(req.body);
    sendSuccess(req, res, await amcService.updateContract(contractId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function transitionAmcContractStatusController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = transitionAmcContractStatusSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await amcService.transitionContractStatus(contractId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function amendAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = amendAmcContractSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await amcService.amendContract(contractId!, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function deleteAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    sendSuccess(req, res, await amcService.deleteContract(contractId!, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function renewAmcContractController(req: Request, res: Response, next: NextFunction) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = renewAmcContractSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await amcService.renewContract(contractId!, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function generateAmcVisitsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = generateAmcVisitsSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await amcService.generateContractVisits(contractId!, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listAmcVisitsController(req: Request, res: Response, next: NextFunction) {
  try {
    const hasPaginationOrFilter =
      req.query.page !== undefined ||
      req.query.pageSize !== undefined ||
      req.query.contractId !== undefined ||
      req.query.status !== undefined ||
      req.query.overdueOnly !== undefined ||
      req.query.search !== undefined ||
      req.query.fromDate !== undefined ||
      req.query.updatedAfter !== undefined;

    if (hasPaginationOrFilter) {
      const query = listAmcVisitsQuerySchema.parse(req.query);
      const result = await amcService.listVisits(query, getAuthContext(req));
      if (!Array.isArray(result)) {
        sendSuccess(req, res, result.items, 200, result.pagination);
        return;
      }
      sendSuccess(req, res, result);
      return;
    }

    sendSuccess(req, res, await amcService.listVisits(undefined, getAuthContext(req)));
  } catch (err) {
    next(err);
  }
}

export async function getAmcVisitDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { visitId } = uuidParam('visitId').parse(req.params);
    sendSuccess(req, res, await amcService.getVisitDetail(visitId!, getAuthContext(req)));
  } catch (err) {
    next(err);
  }
}

export async function downloadAmcVisitReportPdfController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { visitId } = uuidParam('visitId').parse(req.params);
    const { filename, buffer } = await amcService.generateVisitReportPdf(
      visitId!,
      getAuthContext(req),
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function assignAmcVisitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { visitId } = uuidParam('visitId').parse(req.params);
    const input = assignAmcVisitSchema.parse(req.body);
    sendSuccess(req, res, await amcService.assignVisit(visitId!, input, getActorMeta(req)));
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

export async function listAmcPackagesController(req: Request, res: Response, next: NextFunction) {
  try {
    const activeOnly = req.query.activeOnly === 'true';
    sendSuccess(req, res, await amcService.listPackages(activeOnly));
  } catch (err) {
    next(err);
  }
}

export async function createAmcPackageController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createAmcPackageSchema.parse(req.body);
    sendSuccess(req, res, await amcService.createPackage(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateAmcPackageController(req: Request, res: Response, next: NextFunction) {
  try {
    const { packageId } = uuidParam('packageId').parse(req.params);
    const input = updateAmcPackageSchema.parse(req.body);
    sendSuccess(req, res, await amcService.updatePackage(packageId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listAmcRenewalsQueueController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const daysWindow = z.coerce.number().int().min(7).max(365).default(90).parse(req.query.daysWindow);
    sendSuccess(req, res, await amcService.listRenewalsQueue(daysWindow, getAuthContext(req)));
  } catch (err) {
    next(err);
  }
}

export async function upsertAmcRenewalFollowupController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = amcRenewalFollowupSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await amcService.upsertRenewalFollowup(contractId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listAmcBillingMilestonesController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listAmcBillingMilestonesQuerySchema.parse(req.query);
    const result = await amcService.listBillingMilestones(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createAmcBillingMilestoneController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { contractId } = uuidParam('contractId').parse(req.params);
    const input = createAmcBillingMilestoneSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await amcService.createBillingMilestone(contractId!, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function generateAmcMilestoneInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { milestoneId } = uuidParam('milestoneId').parse(req.params);
    const input = generateAmcBillingMilestoneInvoiceSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await amcService.generateMilestoneInvoice(milestoneId!, input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function checkAmcCoverageController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = checkAmcCoverageQuerySchema.parse(req.query);
    sendSuccess(req, res, await amcService.checkCoverage(query));
  } catch (err) {
    next(err);
  }
}

export async function getAmcCalendarController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = amcCalendarQuerySchema.parse(req.query);
    sendSuccess(req, res, await amcService.getCalendar(query, getAuthContext(req)));
  } catch (err) {
    next(err);
  }
}

export async function getAmcReportController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = amcReportQuerySchema.parse(req.query);
    const report = await amcService.runReport(query, getAuthContext(req));

    if (req.query.format === 'pdf') {
      const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="amc-${query.reportType}.pdf"`,
      );
      doc.pipe(res);
      doc.fontSize(16).text(`Revotek Elevators — ${report.title}`, { align: 'left' });
      doc.fontSize(10).text(report.description);
      doc.moveDown(0.5);
      doc.fontSize(9).text(report.summary.map((s) => `${s.label}: ${s.value}`).join('   |   '));
      doc.moveDown(1);
      doc.fontSize(8);
      doc.text(report.columns.map((c) => c.header).join(' | '));
      doc.moveDown(0.3);
      for (const row of report.rows.slice(0, 60)) {
        doc.text(report.columns.map((c) => String(row[c.key] ?? '-')).join(' | '));
      }
      doc.end();
      return;
    }

    sendSuccess(req, res, report);
  } catch (err) {
    next(err);
  }
}

export async function getAmcSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await amcService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateAmcSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = amcSettingsSchema.parse(req.body);
    sendSuccess(req, res, await amcService.updateSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
