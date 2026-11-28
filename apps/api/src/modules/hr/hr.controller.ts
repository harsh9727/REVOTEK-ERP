import type { NextFunction, Request, Response } from 'express';
import {
  createDepartmentSchema,
  createDesignationSchema,
  createEmployeeDocumentSchema,
  createEmployeeSchema,
  createPerformanceReviewSchema,
  listEmployeesQuerySchema,
  updateDepartmentSchema,
  updateDesignationSchema,
  updateEmployeeDocumentSchema,
  updateEmployeeSchema,
  updatePerformanceReviewSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { hrService } from './hr.service.js';

const idSchema = (field: string) => z.object({ [field]: z.string().uuid(`Invalid ${field}`) });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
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
    const { departmentId } = idSchema('departmentId').parse(req.params);
    const input = updateDepartmentSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateDepartment(departmentId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveDepartmentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { departmentId } = idSchema('departmentId').parse(req.params);
    await hrService.archiveDepartment(departmentId!, getActorMeta(req));
    sendSuccess(req, res, { archived: true });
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
    const { designationId } = idSchema('designationId').parse(req.params);
    const input = updateDesignationSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateDesignation(designationId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listEmployeesController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listEmployeesQuerySchema.parse(req.query);
    const result = await hrService.listEmployees(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = idSchema('employeeId').parse(req.params);
    sendSuccess(req, res, await hrService.getEmployee(employeeId!));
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
    const { employeeId } = idSchema('employeeId').parse(req.params);
    const input = updateEmployeeSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateEmployee(employeeId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function archiveEmployeeController(req: Request, res: Response, next: NextFunction) {
  try {
    const { employeeId } = idSchema('employeeId').parse(req.params);
    await hrService.archiveEmployee(employeeId!, getActorMeta(req));
    sendSuccess(req, res, { archived: true });
  } catch (err) {
    next(err);
  }
}

export async function listDocumentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const employeeId = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
    sendSuccess(req, res, await hrService.listDocuments(employeeId));
  } catch (err) {
    next(err);
  }
}

export async function createDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createEmployeeDocumentSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createDocument(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { documentId } = idSchema('documentId').parse(req.params);
    const input = updateEmployeeDocumentSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updateDocument(documentId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listPerformanceController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await hrService.listPerformanceReviews());
  } catch (err) {
    next(err);
  }
}

export async function createPerformanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createPerformanceReviewSchema.parse(req.body);
    sendSuccess(req, res, await hrService.createPerformanceReview(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function updatePerformanceController(req: Request, res: Response, next: NextFunction) {
  try {
    const { reviewId } = idSchema('reviewId').parse(req.params);
    const input = updatePerformanceReviewSchema.parse(req.body);
    sendSuccess(req, res, await hrService.updatePerformanceReview(reviewId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
