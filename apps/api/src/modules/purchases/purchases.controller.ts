import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createGoodsReceiptSchema,
  createPurchaseOrderSchema,
  createPurchaseRequestSchema,
  createPurchaseReturnSchema,
  createSupplierInvoiceSchema,
  createSupplierSchema,
  listPurchaseOrdersQuerySchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { purchasesService } from './purchases.service.js';

function actorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listSuppliersController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listSuppliers());
  } catch (err) {
    next(err);
  }
}

export async function createSupplierController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createSupplierSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createSupplier(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseRequestsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listPurchaseRequests());
  } catch (err) {
    next(err);
  }
}

export async function createPurchaseRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createPurchaseRequestSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createPurchaseRequest(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function approvePurchaseRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const { status } = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
    sendSuccess(req, res, await purchasesService.approvePurchaseRequest(id, status, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseOrdersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listPurchaseOrdersQuerySchema.parse(req.query);
    const result = await purchasesService.listPurchaseOrders(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createPurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createPurchaseOrderSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createPurchaseOrder(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function approvePurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = z.string().uuid().parse(req.params.id);
    sendSuccess(req, res, await purchasesService.approvePurchaseOrder(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listGoodsReceiptsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listGoodsReceipts());
  } catch (err) {
    next(err);
  }
}

export async function createGoodsReceiptController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createGoodsReceiptSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createGoodsReceipt(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listSupplierInvoicesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listSupplierInvoices());
  } catch (err) {
    next(err);
  }
}

export async function createSupplierInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createSupplierInvoiceSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createSupplierInvoice(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseReturnsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listPurchaseReturns());
  } catch (err) {
    next(err);
  }
}

export async function createPurchaseReturnController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createPurchaseReturnSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createPurchaseReturn(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
