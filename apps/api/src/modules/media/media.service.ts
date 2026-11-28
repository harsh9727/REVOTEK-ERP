import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import { and, eq, isNull } from 'drizzle-orm';
import type {
  ConfirmMediaUploadInput,
  MediaAssetItem,
  MediaSignatureRequest,
  MediaSignatureResponse,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { mediaAssets } from '../../db/schema/index.js';
import { BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const DOCUMENT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

function assertAllowedMimeType(category: MediaSignatureRequest['category'], mimeType: string): void {
  const allowed = category === 'employee_document' ? DOCUMENT_MIME_TYPES : IMAGE_MIME_TYPES;
  if (!allowed.has(mimeType)) {
    throw new BadRequestError(`Unsupported file type ${mimeType} for ${category}`);
  }
}

function getConfiguredCloudinary() {
  const env = getEnv();
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new BadRequestError(
      'Cloudinary credentials are not configured on the server. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
    );
  }
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return env;
}

export const mediaService = {
  createUploadSignature(input: MediaSignatureRequest): MediaSignatureResponse {
    assertAllowedMimeType(input.category, input.mimeType);
    const env = getConfiguredCloudinary();

    const timestamp = Math.floor(Date.now() / 1000);
    const sanitizedEntity = input.relatedEntityId.replace(/[^a-zA-Z0-9_-]/g, '');
    const folder = `${env.CLOUDINARY_UPLOAD_FOLDER}/${input.category}`;
    const publicId = `${sanitizedEntity}-${randomUUID()}`;
    const deliveryType = input.category === 'employee_document' ? 'authenticated' : 'upload';

    const paramsToSign: Record<string, string | number> = {
      folder,
      public_id: publicId,
      timestamp,
      type: deliveryType,
    };

    const signature = cloudinary.utils.api_sign_request(
      paramsToSign,
      env.CLOUDINARY_API_SECRET,
    );

    const resourceType = input.mimeType === 'application/pdf' ? 'raw' : 'image';

    return {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      signature,
      folder,
      publicId: `${folder}/${publicId}`,
      deliveryType,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`,
    };
  },

  async registerUploadedAsset(
    input: ConfirmMediaUploadInput,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<MediaAssetItem> {
    assertAllowedMimeType(input.category, input.mimeType);
    const db = getDb();

    const [created] = await db
      .insert(mediaAssets)
      .values({
        provider: 'cloudinary',
        publicId: input.publicId,
        resourceType: input.resourceType,
        deliveryType: input.deliveryType,
        secureUrl: input.deliveryType === 'upload' ? (input.secureUrl ?? null) : null,
        format: input.format ?? null,
        width: input.width ?? null,
        height: input.height ?? null,
        bytes: input.bytes,
        originalFilename: input.originalFilename,
        mimeType: input.mimeType,
        category: input.category,
        ownerUserId: meta.actorUserId,
        relatedEntityType: input.relatedEntityType,
        relatedEntityId: input.relatedEntityId,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to register media asset');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.register',
      entityType: 'media_asset',
      entityId: created.id,
      afterData: {
        publicId: created.publicId,
        category: created.category,
        relatedEntityType: created.relatedEntityType,
        relatedEntityId: created.relatedEntityId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return {
      id: created.id,
      provider: created.provider,
      publicId: created.publicId,
      resourceType: created.resourceType,
      deliveryType: created.deliveryType,
      secureUrl: created.secureUrl,
      format: created.format,
      bytes: created.bytes,
      originalFilename: created.originalFilename,
      mimeType: created.mimeType,
      category: created.category,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async deleteMediaAsset(
    mediaId: string,
    meta: { actorUserId: string; ipAddress: string | null; requestId: string },
  ): Promise<void> {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Media asset not found');
    }

    await db
      .update(mediaAssets)
      .set({ deletedAt: new Date() })
      .where(eq(mediaAssets.id, mediaId));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.delete',
      entityType: 'media_asset',
      entityId: mediaId,
      beforeData: { publicId: existing.publicId },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
