import type { NextFunction, Request, Response } from 'express';
import {
  createInventoryItemSchema,
  createItemCategorySchema,
  createUnitSchema,
  createWarehouseSchema,
  listInventoryItemsQuerySchema,
  stockMovementActionSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { inventoryService } from './inventory.service.js';

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
  };
}

export async function listCategoriesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listCategories());
  } catch (err) {
    next(err);
  }
}

export async function createCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createItemCategorySchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createCategory(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listUnitsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listUnits());
  } catch (err) {
    next(err);
  }
}

export async function createUnitController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createUnitSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createUnit(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listWarehousesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listWarehouses());
  } catch (err) {
    next(err);
  }
}

export async function createWarehouseController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createWarehouseSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createWarehouse(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listItemsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listInventoryItemsQuerySchema.parse(req.query);
    const result = await inventoryService.listItems(query);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function createItemController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createInventoryItemSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createItem(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listLedgerController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listLedger());
  } catch (err) {
    next(err);
  }
}

export async function recordMovementController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = stockMovementActionSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.recordMovement(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
