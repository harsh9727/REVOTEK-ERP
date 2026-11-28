import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  recordCustomerPaymentSchema,
  recordSupplierPaymentSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { financeService } from './finance.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listExpenseCategoriesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listExpenseCategories());
  } catch (err) {
    next(err);
  }
}

export async function createExpenseCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createExpenseCategorySchema.parse(req.body);
    sendSuccess(req, res, await financeService.createExpenseCategory(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listExpensesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listExpenses());
  } catch (err) {
    next(err);
  }
}

export async function createExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createExpenseSchema.parse(req.body);
    sendSuccess(req, res, await financeService.createExpense(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function decideExpenseController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
    sendSuccess(req, res, await financeService.decideExpense(id, status, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listCustomerPaymentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listCustomerPayments());
  } catch (err) {
    next(err);
  }
}

export async function recordCustomerPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = recordCustomerPaymentSchema.parse(req.body);
    sendSuccess(req, res, await financeService.recordCustomerPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listSupplierPaymentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listSupplierPayments());
  } catch (err) {
    next(err);
  }
}

export async function recordSupplierPaymentController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = recordSupplierPaymentSchema.parse(req.body);
    sendSuccess(req, res, await financeService.recordSupplierPayment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listOutstandingController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await financeService.listOutstanding());
  } catch (err) {
    next(err);
  }
}
