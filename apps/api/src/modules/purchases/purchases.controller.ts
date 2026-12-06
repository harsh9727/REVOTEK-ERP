import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  amendPurchaseOrderSchema,
  cancelPurchaseOrderSchema,
  createGoodsReceiptSchema,
  createPurchaseBudgetSchema,
  createPurchaseOrderSchema,
  createPurchaseRequestSchema,
  createPurchaseReturnSchema,
  createQuotationComparisonSchema,
  createQuotationSchema,
  createRfqSchema,
  createSupplierEvaluationSchema,
  createSupplierInvoiceSchema,
  createSupplierSchema,
  decidePurchaseApprovalSchema,
  decidePurchaseBudgetSchema,
  listPurchaseOrdersQuerySchema,
  listPurchaseRequestsQuerySchema,
  purchaseReportQuerySchema,
  purchaseSettingsSchema,
  transitionPurchaseReturnSchema,
  verifySupplierInvoiceSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { sanitizeDownloadFilename } from '../../shared/utils/csv.js';
import { getAuthContext } from '../auth/auth.context.js';
import {
  renderPurchaseOrderPdf,
  renderPurchaseRequestPdf,
  renderQuotationComparisonPdf,
} from './purchases-pdf.helper.js';
import { purchasesService } from './purchases.service.js';

function actorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    actorUserId: auth.user.id,
    ipAddress: req.ip ?? null,
    requestId: getRequestId(req),
    auth,
  };
}

const uuidParam = z.string().uuid('Invalid record UUID');

export async function getPurchaseDashboardController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({
        fromDate: z.string().optional(),
        toDate: z.string().optional(),
        supplierId: z.string().uuid().optional(),
        departmentId: z.string().uuid().optional(),
      })
      .parse(req.query);
    sendSuccess(req, res, await purchasesService.getDashboard(q));
  } catch (err) {
    next(err);
  }
}

export async function listSuppliersController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listSuppliers(getAuthContext(req) ?? undefined));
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
    const query = listPurchaseRequestsQuerySchema.parse(req.query);
    sendSuccess(req, res, await purchasesService.listPurchaseRequests(query, getAuthContext(req) ?? undefined));
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseRequestDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.getPurchaseRequestDetail(id, getAuthContext(req) ?? undefined));
  } catch (err) {
    next(err);
  }
}

export async function downloadPrPdfController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const detail = await purchasesService.getPurchaseRequestDetail(id, getAuthContext(req) ?? undefined);
    const buf = await renderPurchaseRequestPdf(detail);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(detail.requestNumber, 'purchase-request')}.pdf"`,
    );
    res.send(buf);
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

export async function submitPurchaseRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.submitPurchaseRequest(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function approvePurchaseRequestController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    // Support both legacy `{ status: 'approved'|'rejected' }` and new `{ decision, comments, approvedItems }`
    const raw = req.body as Record<string, unknown>;
    if (typeof raw?.status === 'string' && !raw.decision) {
      const legacy = z.object({ status: z.enum(['approved', 'rejected']) }).parse(req.body);
      sendSuccess(
        req,
        res,
        await purchasesService.approvePurchaseRequest(id, legacy.status, actorMeta(req)),
      );
      return;
    }
    const parsed = decidePurchaseApprovalSchema.parse(req.body);
    sendSuccess(
      req,
      res,
      await purchasesService.approvePurchaseRequest(id, parsed.decision, actorMeta(req), parsed),
    );
  } catch (err) {
    next(err);
  }
}

export async function listApprovalsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z.object({ decision: z.string().optional(), entityType: z.string().optional() }).parse(req.query);
    sendSuccess(req, res, await purchasesService.listApprovals(q));
  } catch (err) {
    next(err);
  }
}

export async function decideApprovalController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const parsed = decidePurchaseApprovalSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.decideApproval(id, parsed, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listRfqsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listRfqs());
  } catch (err) {
    next(err);
  }
}

export async function createRfqController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createRfqSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createRfq(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function sendRfqController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.sendRfq(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function closeRfqController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.closeRfq(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listQuotationsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = z
      .object({ rfqId: z.string().uuid().optional(), supplierId: z.string().uuid().optional() })
      .parse(req.query);
    sendSuccess(req, res, await purchasesService.listQuotations(q));
  } catch (err) {
    next(err);
  }
}

export async function createQuotationController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createQuotationSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createQuotation(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function listComparisonsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listComparisons());
  } catch (err) {
    next(err);
  }
}

export async function createComparisonController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createQuotationComparisonSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createComparison(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function downloadComparisonPdfController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const list = await purchasesService.listComparisons();
    const target = list.find((c) => c.id === id);
    if (!target) {
      res.status(404).json({ success: false, message: 'Comparison not found' });
      return;
    }
    const buf = await renderQuotationComparisonPdf(target);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(target.comparisonNumber, 'comparison')}.pdf"`,
    );
    res.send(buf);
  } catch (err) {
    next(err);
  }
}

export async function listPurchaseOrdersController(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listPurchaseOrdersQuerySchema.parse(req.query);
    const result = await purchasesService.listPurchaseOrders(query, getAuthContext(req) ?? undefined);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseOrderDetailController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.getPurchaseOrderDetail(id));
  } catch (err) {
    next(err);
  }
}

export async function downloadPoPdfController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const detail = await purchasesService.getPurchaseOrderDetail(id);
    const buf = await renderPurchaseOrderPdf(detail);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(detail.poNumber, 'purchase-order')}.pdf"`,
    );
    res.send(buf);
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
    const id = uuidParam.parse(req.params.id);
    const body = z.object({ comments: z.string().optional() }).optional().parse(req.body);
    sendSuccess(req, res, await purchasesService.approvePurchaseOrder(id, actorMeta(req), body?.comments));
  } catch (err) {
    next(err);
  }
}

export async function sendPurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.sendPurchaseOrder(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function acknowledgePurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    sendSuccess(req, res, await purchasesService.acknowledgePurchaseOrder(id, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function amendPurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const parsed = amendPurchaseOrderSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.amendPurchaseOrder(id, parsed, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function cancelPurchaseOrderController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const { reason } = cancelPurchaseOrderSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.cancelPurchaseOrder(id, reason, actorMeta(req)));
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

export async function verifySupplierInvoiceController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const parsed = verifySupplierInvoiceSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.verifySupplierInvoice(id, parsed, actorMeta(req)));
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

export async function transitionPurchaseReturnController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const parsed = transitionPurchaseReturnSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.transitionPurchaseReturn(id, parsed, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listBudgetsController(req: Request, res: Response, next: NextFunction) {
  try {
    const fy = typeof req.query.financialYear === 'string' ? req.query.financialYear : undefined;
    sendSuccess(req, res, await purchasesService.listBudgets(fy));
  } catch (err) {
    next(err);
  }
}

export async function createBudgetController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createPurchaseBudgetSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createBudget(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function decideBudgetController(req: Request, res: Response, next: NextFunction) {
  try {
    const id = uuidParam.parse(req.params.id);
    const parsed = decidePurchaseBudgetSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.decideBudget(id, parsed, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}

export async function listSupplierPerformanceController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.listSupplierPerformance());
  } catch (err) {
    next(err);
  }
}

export async function createSupplierEvaluationController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = createSupplierEvaluationSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.createSupplierEvaluation(parsed, actorMeta(req)), 201);
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseReportsController(req: Request, res: Response, next: NextFunction) {
  try {
    const q = purchaseReportQuerySchema.parse(req.query);
    sendSuccess(req, res, await purchasesService.generateReport(q));
  } catch (err) {
    next(err);
  }
}

export async function getPurchaseSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    sendSuccess(req, res, await purchasesService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updatePurchaseSettingsController(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = purchaseSettingsSchema.parse(req.body);
    sendSuccess(req, res, await purchasesService.updateSettings(parsed, actorMeta(req)));
  } catch (err) {
    next(err);
  }
}
