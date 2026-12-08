import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createDepartmentSchema,
  createDesignationSchema,
  createEmployeeDocumentSchema,
  createEmployeeSchema,
  createPerformanceGoalSchema,
  createPerformanceReviewSchema,
  hrDashboardQuerySchema,
  listEmployeeDocumentsQuerySchema,
  listEmployeesQuerySchema,
  updateDepartmentSchema,
  updateDesignationSchema,
  updateEmployeeDocumentSchema,
  updateEmployeeSchema,
  updateMyHrProfileSchema,
  updatePerformanceGoalSchema,
  updatePerformanceReviewSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { hrService } from './hr.service.js';

const hrSettingsSchema = z.object({
  probationDefaultDays: z.coerce.number().int().min(0).max(365).default(90),
  noticePeriodDefaultDays: z.coerce.number().int().min(0).max(180).default(30),
  documentExpiryReminderDays: z.coerce.number().int().min(1).max(180).default(30),
  certificationExpiryReminderDays: z.coerce.number().int().min(1).max(180).default(45),
  birthdayAlertsEnabled: z.boolean().default(true),
  anniversaryAlertsEnabled: z.boolean().default(true),
  autoMarkAbsentCutoffTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default('12:00'),
  fieldVisitGpsRequired: z.boolean().default(false),
});

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

function getRequiredAuth(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return auth;
}

export async function getHrSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrService.getHrSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateHrSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = hrSettingsSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateHrSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getHrDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = hrDashboardQuerySchema.parse(req.query);
    sendSuccess(req, res, await hrService.getDashboardSummary(query, getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function getMyHrProfileController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrService.getMyProfile(getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function updateMyHrProfileController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = updateMyHrProfileSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrService.updateMyProfile(input, getActorMeta(req), getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listDepartmentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrService.listDepartments());
  } catch (err) {
    next(err);
  }
}

export async function createDepartmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createDepartmentSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createDepartment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDepartmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { departmentId } = z.object({ departmentId: z.string().uuid() }).parse(req.params);
    const input = updateDepartmentSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrService.updateDepartment(departmentId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function archiveDepartmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { departmentId } = z.object({ departmentId: z.string().uuid() }).parse(req.params);
    sendSuccess(req, res, await hrService.archiveDepartment(departmentId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listDesignationsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrService.listDesignations());
  } catch (err) {
    next(err);
  }
}

export async function createDesignationController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createDesignationSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createDesignation(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDesignationController(req: Request, res: Response, next: NextFunction) {
  try {
    const { designationId } = z.object({ designationId: z.string().uuid() }).parse(req.params);
    const input = updateDesignationSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrService.updateDesignation(designationId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function archiveDesignationController(req: Request, res: Response, next: NextFunction) {
  try {
    const { designationId } = z.object({ designationId: z.string().uuid() }).parse(req.params);
    sendSuccess(req, res, await hrService.archiveDesignation(designationId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listEmployeesController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listEmployeesQuerySchema.parse(req.query);
    const result = await hrService.listEmployees(query, getRequiredAuth(req));
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function listWorkLocationsController(req: Request, res: Response, next: NextFunction) {
  try {
    const locations = await hrService.listWorkLocations(getRequiredAuth(req));
    sendSuccess(req, res, locations);
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.params);
    sendSuccess(req, res, await hrService.getEmployee(employeeId, getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeProfileController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.params);
    sendSuccess(req, res, await hrService.getEmployeeProfile(employeeId, getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createEmployeeSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createEmployee(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.params);
    const input = updateEmployeeSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateEmployee(employeeId, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid() }).parse(req.params);
    sendSuccess(req, res, await hrService.archiveEmployee(employeeId, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listEmployeeDocumentsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listEmployeeDocumentsQuerySchema.parse(req.query);
    sendSuccess(req, res, await hrService.listDocuments(query, getRequiredAuth(req)));
  } catch (err) {
    next(err);
  }
}

export async function createEmployeeDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createEmployeeDocumentSchema.parse(req.body);
    const created = await hrService.createDocument(
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, created, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateEmployeeDocumentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { documentId } = z.object({ documentId: z.string().uuid() }).parse(req.params);
    const input = updateEmployeeDocumentSchema.parse(req.body);
    const updated = await hrService.updateDocument(
      documentId,
      input,
      getActorMeta(req),
      getRequiredAuth(req),
    );
    sendSuccess(req, res, updated);
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeDocumentDownloadUrlController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { documentId } = z.object({ documentId: z.string().uuid() }).parse(req.params);
    const signed = await hrService.getDocumentDownloadUrl(
      documentId,
      getRequiredAuth(req),
      getActorMeta(req),
    );
    sendSuccess(req, res, signed);
  } catch (err) {
    next(err);
  }
}

export async function listPerformanceReviewsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await hrService.listPerformanceReviews(employeeId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function createPerformanceReviewController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createPerformanceReviewSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createPerformanceReview(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updatePerformanceReviewController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { reviewId } = z.object({ reviewId: z.string().uuid() }).parse(req.params);
    const input = updatePerformanceReviewSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrService.updatePerformanceReview(reviewId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listPerformanceGoalsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { employeeId } = z.object({ employeeId: z.string().uuid().optional() }).parse(req.query);
    sendSuccess(
      req,
      res,
      await hrService.listPerformanceGoals(employeeId, getRequiredAuth(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function createPerformanceGoalController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createPerformanceGoalSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createPerformanceGoal(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updatePerformanceGoalController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { goalId } = z.object({ goalId: z.string().uuid() }).parse(req.params);
    const input = updatePerformanceGoalSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await hrService.updatePerformanceGoal(goalId, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}
