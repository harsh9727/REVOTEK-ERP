import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  approveMonthAttendanceSchema,
  createEmployeeLoanSchema,
  createSalaryAdvanceSchema,
  payrollPolicySchema,
  recalculatePayrollRunSchema,
  runMonthlyPayrollSchema,
  upsertAttendanceReviewSchema,
  upsertSalaryStructureSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { payrollService } from './payroll.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function getPayrollPolicyController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await payrollService.getPolicy());
  } catch (err) {
    next(err);
  }
}

export async function updatePayrollPolicyController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = payrollPolicySchema.parse(req.body);
    sendSuccess(req, res, await payrollService.updatePolicy(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listStructuresController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await payrollService.listStructures());
  } catch (err) {
    next(err);
  }
}

export async function upsertStructureController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = upsertSalaryStructureSchema.parse(req.body);
    sendSuccess(req, res, await payrollService.upsertStructure(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listAdvancesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await payrollService.listAdvances());
  } catch (err) {
    next(err);
  }
}

export async function createAdvanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createSalaryAdvanceSchema.parse(req.body);
    sendSuccess(req, res, await payrollService.createAdvance(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listLoansController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await payrollService.listLoans());
  } catch (err) {
    next(err);
  }
}

export async function createLoanController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createEmployeeLoanSchema.parse(req.body);
    sendSuccess(req, res, await payrollService.createLoan(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getAttendancePreviewController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { payrollMonth } = runMonthlyPayrollSchema.parse(req.query);
    sendSuccess(req, res, await payrollService.getAttendancePreview(payrollMonth));
  } catch (err) {
    next(err);
  }
}

export async function upsertAttendanceReviewController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = upsertAttendanceReviewSchema.parse(req.body);
    sendSuccess(req, res, await payrollService.upsertAttendanceReview(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function approveAllMonthAttendanceController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { payrollMonth } = approveMonthAttendanceSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await payrollService.approveAllMonthAttendance(payrollMonth, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listRunsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await payrollService.listRuns());
  } catch (err) {
    next(err);
  }
}

export async function getRunDetailsController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await payrollService.getRunDetails(id));
  } catch (err) {
    next(err);
  }
}

export async function runMonthlyController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = runMonthlyPayrollSchema.parse(req.body);
    sendSuccess(req, res, await payrollService.runMonthly(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function recalculateRunController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const input = recalculatePayrollRunSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await payrollService.recalculateDraftRun(id, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function updateRunStatusController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = z.object({ status: z.enum(['approved', 'paid']) }).parse(req.body);
    sendSuccess(req, res, await payrollService.updateRunStatus(id, status, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getStatutorySummaryController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { payrollMonth } = z
      .object({ payrollMonth: z.string().regex(/^\d{4}-\d{2}$/).optional() })
      .parse(req.query);
    sendSuccess(req, res, await payrollService.getStatutorySummary(payrollMonth));
  } catch (err) {
    next(err);
  }
}

export async function listPayslipsController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    sendSuccess(req, res, await payrollService.listPayslips(auth));
  } catch (err) {
    next(err);
  }
}

export async function downloadPayslipPdfController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const id = z.string().uuid().parse(req.params.id);
    const { filename, buffer } = await payrollService.generatePayslipPdf(id, auth);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}

export async function getMySalaryStructureController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    sendSuccess(req, res, await payrollService.getMySalaryStructure(auth));
  } catch (err) {
    next(err);
  }
}

export async function listMyAdvancesController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    sendSuccess(req, res, await payrollService.listMyAdvances(auth));
  } catch (err) {
    next(err);
  }
}

export async function listMyLoansController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    sendSuccess(req, res, await payrollService.listMyLoans(auth));
  } catch (err) {
    next(err);
  }
}
