import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  confirmMediaUploadSchema,
  MEDIA_CATEGORIES,
  mediaSignatureRequestSchema,
} from '@revotek/shared';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { mediaService } from './media.service.js';

const mediaIdParamsSchema = z.object({
  mediaId: z.string().uuid(),
});

const listMediaQuerySchema = z.object({
  relatedEntityType: z.string().trim().min(1).optional(),
  relatedEntityId: z.string().trim().min(1).optional(),
  category: z.enum(MEDIA_CATEGORIES).optional(),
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

export function createUploadSignatureController(req: Request, res: Response, next: NextFunction): void {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const input = mediaSignatureRequestSchema.parse(req.body);
    Promise.resolve(mediaService.createUploadSignature(input, auth))
      .then((signature) => sendSuccess(req, res, signature))
      .catch(next);
  } catch (err) {
    next(err);
  }
}

export async function registerMediaAssetController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const input = confirmMediaUploadSchema.parse(req.body);
    const asset = await mediaService.registerUploadedAsset(input, getActorMeta(req), auth);
    sendSuccess(req, res, asset, 201);
  } catch (err) {
    next(err);
  }
}

export async function listMediaAssetsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const query = listMediaQuerySchema.parse(req.query);
    const assets = await mediaService.listMediaAssets(query, auth);
    sendSuccess(req, res, assets);
  } catch (err) {
    next(err);
  }
}

export async function getMediaSignedUrlController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const { mediaId } = mediaIdParamsSchema.parse(req.params);
    const signed = await mediaService.getSignedDownloadUrl(mediaId, auth, getActorMeta(req));
    sendSuccess(req, res, signed);
  } catch (err) {
    next(err);
  }
}

export async function deleteMediaAssetController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();
    const { mediaId } = mediaIdParamsSchema.parse(req.params);
    await mediaService.deleteMediaAsset(mediaId, getActorMeta(req), auth);
    sendSuccess(req, res, { deleted: true });
  } catch (err) {
    next(err);
  }
}
