import type { NextFunction, Request, Response } from 'express';
import { confirmMediaUploadSchema, mediaSignatureRequestSchema } from '@revotek/shared';
import { z } from 'zod';
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { getRequestId } from '../../shared/http/request-context.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { mediaService } from './media.service.js';

const mediaIdParamSchema = z.object({
  mediaId: z.string().uuid('Invalid media ID'),
});

export function createUploadSignatureController(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  try {
    const input = mediaSignatureRequestSchema.parse(req.body);
    const signature = mediaService.createUploadSignature(input);
    sendSuccess(req, res, signature);
  } catch (err) {
    next(err);
  }
}

export async function confirmMediaUploadController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const auth = getAuthContext(req);
    if (!auth) throw new UnauthorizedError();

    const input = confirmMediaUploadSchema.parse(req.body);
    const asset = await mediaService.registerUploadedAsset(input, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, asset, 201);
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

    const { mediaId } = mediaIdParamSchema.parse(req.params);
    await mediaService.deleteMediaAsset(mediaId, {
      actorUserId: auth.user.id,
      ipAddress: req.ip ?? null,
      requestId: getRequestId(req),
    });
    sendSuccess(req, res, { deleted: true });
  } catch (err) {
    next(err);
  }
}
