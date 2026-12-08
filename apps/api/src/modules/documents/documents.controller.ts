import type { NextFunction, Request, Response } from 'express';
import {
  createCommercialDocumentSchema,
  listCommercialDocumentsQuerySchema,
  updateCommercialDocumentSchema,
  updateCommercialDocumentStatusSchema,
} from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { documentsService } from './documents.service.js';

const docIdSchema = z.object({ documentId: z.string().uuid('Invalid document ID') });

function getActorMeta(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return {
    auth,
    meta: {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    },
  };
}

export async function listDocumentsController(req: Request, res: Response, next: NextFunction) {
  try {
    const { auth } = getActorMeta(req);
    const query = listCommercialDocumentsQuerySchema.parse(req.query);
    const result = await documentsService.listDocuments(query, auth);
    sendSuccess(req, res, result.items, 200, result.pagination);
  } catch (err) {
    next(err);
  }
}

export async function getDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { auth } = getActorMeta(req);
    const { documentId } = docIdSchema.parse(req.params);
    sendSuccess(req, res, await documentsService.getDocument(documentId, auth));
  } catch (err) {
    next(err);
  }
}

export async function createDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { auth, meta } = getActorMeta(req);
    const input = createCommercialDocumentSchema.parse(req.body);
    sendSuccess(req, res, await documentsService.createDocument(input, meta, auth), 201);
  } catch (err) {
    next(err);
  }
}

export async function updateDocumentController(req: Request, res: Response, next: NextFunction) {
  try {
    const { auth, meta } = getActorMeta(req);
    const { documentId } = docIdSchema.parse(req.params);
    const input = updateCommercialDocumentSchema.parse(req.body);
    sendSuccess(req, res, await documentsService.updateDraftDocument(documentId, input, meta, auth));
  } catch (err) {
    next(err);
  }
}

export async function updateDocumentStatusController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { auth, meta } = getActorMeta(req);
    const { documentId } = docIdSchema.parse(req.params);
    const input = updateCommercialDocumentStatusSchema.parse(req.body);
    sendSuccess(req, res, await documentsService.updateStatus(documentId, input, auth, meta));
  } catch (err) {
    next(err);
  }
}

export async function downloadDocumentPdfController(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const { auth } = getActorMeta(req);
    const { documentId } = docIdSchema.parse(req.params);
    const { filename, buffer } = await documentsService.generatePdf(documentId, auth);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
}
