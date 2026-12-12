import type { NextFunction, Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import {
  acknowledgeMaterialIssueSchema,
  assignToolSchema,
  createGrnDraftOrPostSchema,
  createInventoryItemSchema,
  createInventoryToolSchema,
  createItemCategorySchema,
  createMaterialIssueSchema,
  createMaterialReservationSchema,
  createMaterialReturnSchema,
  createSerialBatchSchema,
  createStockAdjustmentSchema,
  createStockTransferSchema,
  createUnitSchema,
  createWarehouseSchema,
  decideMaterialIssueSchema,
  decideStockAdjustmentSchema,
  inventoryReportQuerySchema,
  inventorySettingsSchema,
  listInventoryItemsQuerySchema,
  listInventoryOperationsQuerySchema,
  listStockLedgerQuerySchema,
  receiveStockTransferSchema,
  returnToolSchema,
  stockMovementActionSchema,
  updateInventoryItemSchema,
  updateItemCategorySchema,
  updateSerialBatchStatusSchema,
  updateUnitSchema,
  updateWarehouseSchema,
  verifyGrnSchema,
  verifyMaterialReturnSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { sanitizeDownloadFilename } from '../../shared/utils/csv.js';
import { getAuthContext } from '../auth/auth.context.js';
import { inventoryService } from './inventory.service.js';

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

export async function getInventoryDashboardController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await inventoryService.getDashboard());
  } catch (err) {
    next(err);
  }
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
export async function updateCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    const input = updateItemCategorySchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.updateCategory(id!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function deleteCategoryController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    sendSuccess(req, res, await inventoryService.deleteCategory(id!, getActorMeta(req)));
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
export async function updateUnitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    const input = updateUnitSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.updateUnit(id!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function deleteUnitController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    sendSuccess(req, res, await inventoryService.deleteUnit(id!));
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
export async function updateWarehouseController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    const input = updateWarehouseSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.updateWarehouse(id!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function deleteWarehouseController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    sendSuccess(req, res, await inventoryService.deleteWarehouse(id!, getActorMeta(req)));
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
export async function getItemDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    sendSuccess(req, res, await inventoryService.getItemDetail(id!));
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
export async function updateItemController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    const input = updateInventoryItemSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.updateItem(id!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function deleteItemController(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    sendSuccess(req, res, await inventoryService.deleteOrArchiveItem(id!, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listStockBalancesController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(
      req,
      res,
      await inventoryService.listStockBalances({
        warehouseId: typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
        itemId: typeof req.query.itemId === 'string' ? req.query.itemId : undefined,
        categoryId: typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined,
        lowStockOnly: req.query.lowStockOnly === 'true',
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function reconcileStockController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(
      req,
      res,
      await inventoryService.reconcileStock(
        typeof req.query.itemId === 'string' ? req.query.itemId : undefined,
        typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function listLedgerController(req: Request, res: Response, next: NextFunction) {
  try {
    const hasFilters =
      req.query.page !== undefined ||
      req.query.warehouseId !== undefined ||
      req.query.itemId !== undefined ||
      req.query.movementType !== undefined;

    if (hasFilters) {
      const query = listStockLedgerQuerySchema.parse(req.query);
      const resData = await inventoryService.listLedger(query);
      if (!Array.isArray(resData)) {
        sendSuccess(req, res, resData.items, 200, resData.pagination);
        return;
      }
      sendSuccess(req, res, resData);
      return;
    }

    sendSuccess(req, res, await inventoryService.listLedger());
  } catch (err) {
    next(err);
  }
}

export async function recordMovementController(req: Request, res: Response, next: NextFunction) {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const input = stockMovementActionSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.recordMovement(input, getActorMeta(req), auth), 201);
  } catch (err) {
    next(err);
  }
}

export async function listGrnsController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listInventoryOperationsQuerySchema.parse(req.query);
    const resData = await inventoryService.listGrns(query);
    sendSuccess(req, res, resData.items, 200, resData.pagination);
  } catch (err) {
    next(err);
  }
}
export async function createGrnController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createGrnDraftOrPostSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createGrn(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
export async function verifyGrnController(req: Request, res: Response, next: NextFunction) {
  try {
    const { grnId } = uuidParam('grnId').parse(req.params);
    const input = verifyGrnSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.verifyGrn(grnId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listMaterialIssuesController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listInventoryOperationsQuerySchema.parse(req.query);
    const resData = await inventoryService.listMaterialIssues(query, getAuthContext(req));
    sendSuccess(req, res, resData.items, 200, resData.pagination);
  } catch (err) {
    next(err);
  }
}
export async function createMaterialIssueController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createMaterialIssueSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.createMaterialIssue(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}
export async function decideMaterialIssueController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { issueId } = uuidParam('issueId').parse(req.params);
    const input = decideMaterialIssueSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.decideMaterialIssue(issueId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}
export async function acknowledgeMaterialIssueController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { issueId } = uuidParam('issueId').parse(req.params);
    const input = acknowledgeMaterialIssueSchema.parse(req.body ?? {});
    sendSuccess(
      req,
      res,
      await inventoryService.acknowledgeMaterialIssue(issueId!, input.remarks, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function downloadMaterialIssueSlipController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { issueId } = uuidParam('issueId').parse(req.params);
    const listRes = await inventoryService.listMaterialIssues(
      { page: 1, pageSize: 100, status: 'all' },
      getAuthContext(req),
    );
    const issue = listRes.items.find((i) => i.id === issueId);
    if (!issue) {
      res.status(404).json({ success: false, error: { message: 'Material issue not found' } });
      return;
    }
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(issue.issueNumber, 'material-issue')}_Slip.pdf"`,
    );
    doc.pipe(res);
    doc.fontSize(16).text(`Revotek Elevators — Material Issue Slip (${issue.issueNumber})`);
    doc.moveDown(0.5);
    doc.fontSize(10).text(`Date: ${issue.issueDate}   |   Warehouse: ${issue.warehouseName}`);
    doc.text(`Employee: ${issue.employeeName ?? '-'}   |   Status: ${issue.status.toUpperCase()}`);
    if (issue.customerName || issue.siteName) {
      doc.text(`Site: ${issue.customerName ?? ''} — ${issue.siteName ?? ''} ${issue.elevatorCode ?? ''}`);
    }
    doc.text(`Purpose: ${issue.purpose}`);
    doc.moveDown(1);
    doc.fontSize(9).text('SKU | Item | Requested | Issued | Used | Returned');
    for (const line of issue.items) {
      doc.text(
        `${line.itemSku} | ${line.itemName} | ${line.requestedQuantity} | ${line.issuedQuantity} | ${line.usedQuantity} | ${line.returnedQuantity}`,
      );
    }
    doc.end();
  } catch (err) {
    next(err);
  }
}

export async function listMaterialReturnsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = listInventoryOperationsQuerySchema.parse(req.query);
    const resData = await inventoryService.listMaterialReturns(query, getAuthContext(req));
    sendSuccess(req, res, resData.items, 200, resData.pagination);
  } catch (err) {
    next(err);
  }
}
export async function createMaterialReturnController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createMaterialReturnSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.createMaterialReturn(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}
export async function verifyMaterialReturnController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { returnId } = uuidParam('returnId').parse(req.params);
    const input = verifyMaterialReturnSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.verifyMaterialReturn(returnId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listTransfersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listInventoryOperationsQuerySchema.parse(req.query);
    const resData = await inventoryService.listTransfers(query);
    sendSuccess(req, res, resData.items, 200, resData.pagination);
  } catch (err) {
    next(err);
  }
}
export async function createTransferController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createStockTransferSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createTransfer(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
export async function dispatchTransferController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { transferId } = uuidParam('transferId').parse(req.params);
    sendSuccess(req, res, await inventoryService.dispatchTransfer(transferId!, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function receiveTransferController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { transferId } = uuidParam('transferId').parse(req.params);
    const input = receiveStockTransferSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.receiveTransfer(transferId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listAdjustmentsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listAdjustments());
  } catch (err) {
    next(err);
  }
}
export async function createAdjustmentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createStockAdjustmentSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createAdjustment(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
export async function decideAdjustmentController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { adjustmentId } = uuidParam('adjustmentId').parse(req.params);
    const input = decideStockAdjustmentSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.decideAdjustment(adjustmentId!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listReservationsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await inventoryService.listReservations());
  } catch (err) {
    next(err);
  }
}
export async function createReservationController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createMaterialReservationSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.createReservation(input, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}
export async function releaseReservationController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { reservationId } = uuidParam('reservationId').parse(req.params);
    sendSuccess(
      req,
      res,
      await inventoryService.releaseReservation(reservationId!, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}
export async function convertReservationController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { reservationId } = uuidParam('reservationId').parse(req.params);
    sendSuccess(
      req,
      res,
      await inventoryService.convertReservationToIssue(reservationId!, getActorMeta(req)),
      201,
    );
  } catch (err) {
    next(err);
  }
}

export async function listSerialBatchesController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(
      req,
      res,
      await inventoryService.listSerialBatches({
        itemId: typeof req.query.itemId === 'string' ? req.query.itemId : undefined,
        warehouseId: typeof req.query.warehouseId === 'string' ? req.query.warehouseId : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}
export async function createSerialBatchController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = createSerialBatchSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createSerialBatch(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
export async function updateSerialBatchStatusController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { id } = uuidParam('id').parse(req.params);
    const input = updateSerialBatchStatusSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await inventoryService.updateSerialBatchStatus(id!, input, getActorMeta(req)),
    );
  } catch (err) {
    next(err);
  }
}

export async function listToolsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await inventoryService.listTools(getAuthContext(req)));
  } catch (err) {
    next(err);
  }
}
export async function createToolController(req: Request, res: Response, next: NextFunction) {
  try {
    const input = createInventoryToolSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.createTool(input, getActorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}
export async function assignToolController(req: Request, res: Response, next: NextFunction) {
  try {
    const { toolId } = uuidParam('toolId').parse(req.params);
    const input = assignToolSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.assignTool(toolId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
export async function returnToolController(req: Request, res: Response, next: NextFunction) {
  try {
    const { toolId } = uuidParam('toolId').parse(req.params);
    const input = returnToolSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.returnTool(toolId!, input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function getInventoryReportController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const query = inventoryReportQuerySchema.parse(req.query);
    const report = await inventoryService.runReport(query);
    if (req.query.format === 'pdf') {
      const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="inventory-${query.reportType}.pdf"`,
      );
      doc.pipe(res);
      doc.fontSize(16).text(`Revotek Elevators — ${report.title}`);
      doc.fontSize(10).text(report.description);
      doc.moveDown(0.5);
      doc.fontSize(9).text(report.summary.map((s) => `${s.label}: ${s.value}`).join('   |   '));
      doc.moveDown(1);
      doc.fontSize(8).text(report.columns.map((c) => c.header).join(' | '));
      for (const r of report.rows.slice(0, 60)) {
        doc.text(report.columns.map((c) => String(r[c.key] ?? '-')).join(' | '));
      }
      doc.end();
      return;
    }
    sendSuccess(req, res, report);
  } catch (err) {
    next(err);
  }
}

export async function getInventorySettingsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    sendSuccess(req, res, await inventoryService.getSettings());
  } catch (err) {
    next(err);
  }
}
export async function updateInventorySettingsController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const input = inventorySettingsSchema.parse(req.body);
    sendSuccess(req, res, await inventoryService.updateSettings(input, getActorMeta(req)));
  } catch (err) {
    next(err);
  }
}
