import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { recordExportParamsSchema } from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { getAuthContext } from '../auth/auth.context.js';
import { recordExportService } from './record-export.service.js';

function createExportRateLimiter() {
  const env = getEnv();
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    keyGenerator: (req) => {
      const auth = getAuthContext(req);
      return auth?.user.id ?? req.ip ?? 'anonymous';
    },
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'EXPORT_RATE_LIMIT_EXCEEDED',
          message: 'Too many record exports requested. Please wait a moment and try again.',
        },
        meta: {
          requestId: getRequestId(req),
        },
      });
    },
  });
}

export function createRecordExportRouter(): Router {
  const router = Router();
  router.use(requireAuth);
  router.use(createExportRateLimiter());

  router.get(
    '/records/:entityType/:id/data',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const { entityType, id } = recordExportParamsSchema.parse(req.params);
        const { document } = await recordExportService.buildRecordExport(entityType, id, auth);

        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'record.export_xlsx',
          entityType,
          entityId: id,
          afterData: { filenameBase: document.filenameBase },
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });

        sendSuccess(req, res, document);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get(
    '/records/:entityType/:id/pdf',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const auth = getAuthContext(req);
        if (!auth) throw new UnauthorizedError();
        const { entityType, id } = recordExportParamsSchema.parse(req.params);
        const { buffer, filename, document } = await recordExportService.renderRecordPdf(
          entityType,
          id,
          auth,
        );

        await recordAuditEvent({
          actorUserId: auth.user.id,
          action: 'record.export_pdf',
          entityType,
          entityId: id,
          afterData: { filenameBase: document.filenameBase },
          ipAddress: req.ip ?? null,
          requestId: getRequestId(req),
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.send(buffer);
      } catch (err) {
        next(err);
      }
    },
  );

  return router;
}
