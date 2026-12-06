import crypto from 'node:crypto';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  isImageUpload,
  MAX_DOCUMENT_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
  type ConfirmMediaUploadInput,
  type MediaAssetItem,
  type MediaCategory,
  type MediaSignatureRequest,
  type MediaSignatureResponse,
  type MediaSignedUrlResponse,
} from '@revotek/shared';
import { getEnv } from '../../config/env.js';
import { getDb } from '../../db/index.js';
import { mediaAssets } from '../../db/schema/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { getLogger } from '../../shared/logger/logger.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { assertCanAccessCustomerId, resolveCustomerAccessScope } from '../customers/customers.scope.js';
import { resolveHrAccessScope } from '../hr/hr.scope.js';

const CONFIDENTIAL_CATEGORIES = new Set<string>([
  'employee_document',
  'candidate_resume',
  'training_certificate',
  'leave_supporting_doc',
  'task_document',
  'customer_signature',
  'customer_document',
  'site_document',
  'elevator_document',
  'service_report_pdf',
  'hr_policy_document',
  'amc_document',
  'sales_document',
  'finance_document',
  'purchase_document',
  'inventory_document',
  'legal_document',
  'company_document',
  'general_document',
]);

const DOCUMENT_ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const IMAGE_ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const BLOCKED_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.sh',
  '.ps1',
  '.msi',
  '.dll',
  '.vbs',
  '.js',
  '.mjs',
  '.cjs',
  '.php',
  '.py',
  '.html',
  '.htm',
  '.svg',
  '.jar',
  '.com',
  '.scr',
]);

const MAX_IMAGE_BYTES = MAX_IMAGE_UPLOAD_BYTES;
const MAX_DOCUMENT_BYTES = MAX_DOCUMENT_UPLOAD_BYTES;

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

function getValidatedCloudinaryConfig() {
  const env = getEnv();
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
    throw new BadRequestError('Cloudinary upload credentials are not configured on the server.');
  }
  return {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    rootFolder: env.CLOUDINARY_UPLOAD_FOLDER || 'revotek-erp',
  };
}

function validateUploadSecurity(input: {
  category: MediaCategory;
  filename: string;
  mimeType: string;
  bytes: number;
}): void {
  const ext = path.extname(input.filename).toLowerCase();
  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    throw new BadRequestError(`Executable or active script file extension '${ext}' is blocked.`);
  }

  const isDocCategory = CONFIDENTIAL_CATEGORIES.has(input.category);
  const allowedMimes = isDocCategory ? DOCUMENT_ALLOWED_MIMES : IMAGE_ALLOWED_MIMES;
  if (!allowedMimes.has(input.mimeType)) {
    throw new BadRequestError(
      `Unsupported MIME type '${input.mimeType}' for category '${input.category}'.`,
    );
  }

  if (isImageUpload(input.mimeType, input.filename)) {
    if (input.bytes >= MAX_IMAGE_BYTES) {
      throw new BadRequestError('Image size must be less than 500 KB.');
    }
    return;
  }

  if (input.bytes > MAX_DOCUMENT_BYTES) {
    throw new BadRequestError(
      `File exceeds the maximum allowed size (${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB).`,
    );
  }
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'general';
}

function signCloudinaryParams(params: Record<string, string | number>, apiSecret: string): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${sorted}${apiSecret}`).digest('hex');
}

function isAssetConfidential(row: typeof mediaAssets.$inferSelect): boolean {
  return (
    CONFIDENTIAL_CATEGORIES.has(row.category) ||
    row.deliveryType === 'authenticated' ||
    row.deliveryType === 'private'
  );
}

function mapMediaAsset(row: typeof mediaAssets.$inferSelect): MediaAssetItem {
  return {
    id: row.id,
    provider: row.provider,
    publicId: row.publicId,
    resourceType: row.resourceType,
    deliveryType: row.deliveryType,
    secureUrl: isAssetConfidential(row) ? null : row.secureUrl,
    format: row.format,
    bytes: row.bytes,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    category: row.category,
    createdAt: row.createdAt.toISOString(),
  };
}

export const mediaService = {
  createUploadSignature(input: MediaSignatureRequest): MediaSignatureResponse {
    const cfg = getValidatedCloudinaryConfig();
    validateUploadSecurity(input);

    const deliveryType = CONFIDENTIAL_CATEGORIES.has(input.category) ? 'authenticated' : 'upload';
    const folder = `${cfg.rootFolder}/${input.category}/${sanitizeSegment(input.relatedEntityId)}`;
    const baseName = path
      .basename(input.filename, path.extname(input.filename))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 40);
    const publicId = `${baseName || 'file'}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const timestamp = Math.floor(Date.now() / 1000);

    const isDocCategory = CONFIDENTIAL_CATEGORIES.has(input.category);
    const allowedFormats = isDocCategory
      ? 'pdf,doc,docx,xls,xlsx,csv,jpg,jpeg,png,webp'
      : 'jpg,jpeg,png,webp';

    const signature = signCloudinaryParams(
      {
        allowed_formats: allowedFormats,
        folder,
        public_id: publicId,
        timestamp,
        type: deliveryType,
      },
      cfg.apiSecret,
    );

    return {
      cloudName: cfg.cloudName,
      apiKey: cfg.apiKey,
      timestamp,
      signature,
      folder,
      publicId: `${folder}/${publicId}`,
      deliveryType,
      uploadUrl: `https://api.cloudinary.com/v1_1/${cfg.cloudName}/auto/upload`,
      allowedFormats,
    };
  },

  async registerUploadedAsset(input: ConfirmMediaUploadInput, meta: ActorMeta): Promise<MediaAssetItem> {
    validateUploadSecurity({
      category: input.category,
      filename: input.originalFilename,
      mimeType: input.mimeType,
      bytes: input.bytes,
    });

    const confidential = CONFIDENTIAL_CATEGORIES.has(input.category);
    const deliveryType = confidential ? 'authenticated' : input.deliveryType;
    const env = getEnv();

    if (input.secureUrl) {
      const expectedPrefix = env.CLOUDINARY_CLOUD_NAME
        ? `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`
        : 'https://res.cloudinary.com/';
      if (!input.secureUrl.startsWith(expectedPrefix)) {
        throw new BadRequestError('Uploaded asset URL must originate from the configured Cloudinary cloud.');
      }
    }

    const db = getDb();
    const [created] = await db
      .insert(mediaAssets)
      .values({
        category: input.category,
        relatedEntityType: input.relatedEntityType,
        relatedEntityId: input.relatedEntityId,
        provider: 'cloudinary',
        publicId: input.publicId,
        secureUrl: input.secureUrl ?? null,
        resourceType: input.resourceType,
        format: input.format ?? null,
        mimeType: input.mimeType,
        bytes: input.bytes,
        width: input.width ?? null,
        height: input.height ?? null,
        originalFilename: input.originalFilename,
        ownerUserId: meta.actorUserId,
        deliveryType,
      })
      .returning();

    if (!created) {
      throw new BadRequestError('Failed to register media asset.');
    }

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.register',
      entityType: 'media_asset',
      entityId: created.id,
      afterData: {
        category: created.category,
        relatedEntityType: created.relatedEntityType,
        relatedEntityId: created.relatedEntityId,
        deliveryType: created.deliveryType,
        isConfidential: confidential,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return mapMediaAsset(created);
  },

  async listMediaAssets(
    query: { relatedEntityType?: string; relatedEntityId?: string; category?: MediaCategory },
    auth: AuthContext,
  ): Promise<MediaAssetItem[]> {
    const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
    const db = getDb();
    const conds = [isNull(mediaAssets.deletedAt)];
    if (query.relatedEntityType) {
      conds.push(eq(mediaAssets.relatedEntityType, query.relatedEntityType));
    }
    if (query.relatedEntityId) {
      conds.push(eq(mediaAssets.relatedEntityId, query.relatedEntityId));
    }
    if (query.category) {
      conds.push(eq(mediaAssets.category, query.category));
    }

    const rows = await db
      .select()
      .from(mediaAssets)
      .where(and(...conds))
      .orderBy(desc(mediaAssets.createdAt))
      .limit(100);

    const filtered = rows.filter((row) => {
      if (!isAssetConfidential(row)) {
        if (
          scope.isFullHrAdmin ||
          auth.permissions.includes('media.read') ||
          auth.permissions.includes('media.upload') ||
          row.ownerUserId === auth.user.id ||
          Boolean(query.relatedEntityType && query.relatedEntityId)
        ) {
          return true;
        }
        return false;
      }
      if (scope.isFullHrAdmin) return true;
      if (row.ownerUserId === auth.user.id) return true;
      if (
        row.relatedEntityType === 'employee' &&
        (row.relatedEntityId === scope.ownEmployeeId ||
          scope.teamEmployeeIds.includes(row.relatedEntityId))
      ) {
        return true;
      }
      if (row.relatedEntityType === 'candidate' && auth.permissions.includes('recruitment.read')) {
        return true;
      }
      if (row.relatedEntityType === 'task' && auth.permissions.includes('tasks.read')) {
        return true;
      }
      if (
        (row.relatedEntityType === 'customer' ||
          row.relatedEntityType === 'site' ||
          row.relatedEntityType === 'elevator') &&
        (auth.permissions.includes('customer_documents.manage') ||
          auth.permissions.includes('customer_documents.read') ||
          auth.permissions.includes('customers.read'))
      ) {
        return true;
      }
      if (
        (row.category === 'finance_document' ||
          ['finance', 'expense', 'finance_income', 'supplier_invoice', 'customer_payment', 'supplier_payment'].includes(
            row.relatedEntityType,
          )) &&
        (auth.permissions.includes('finance.read') ||
          auth.permissions.includes('expenses.read') ||
          auth.permissions.includes('payments.read') ||
          auth.permissions.includes('finance.income.read') ||
          auth.permissions.includes('invoices.read'))
      ) {
        return true;
      }
      return false;
    });

    return filtered.map(mapMediaAsset);
  },

  async issueAuthorizedDownloadUrl(
    mediaId: string,
    meta: ActorMeta,
  ): Promise<MediaSignedUrlResponse> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    if (isAssetConfidential(asset)) {
      const cfg = getValidatedCloudinaryConfig();
      cloudinary.config({
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        secure: true,
      });

      const expiresAtSeconds = Math.floor(Date.now() / 1000) + 300;
      const deliveryType = asset.deliveryType === 'private' ? 'private' : 'authenticated';
      const signedUrl = cloudinary.utils.private_download_url(
        asset.publicId,
        asset.format ?? '',
        {
          resource_type: asset.resourceType,
          type: deliveryType,
          expires_at: expiresAtSeconds,
        },
      );

      await recordAuditEvent({
        actorUserId: meta.actorUserId,
        action: 'media.signed_url_issued',
        entityType: 'media_asset',
        entityId: asset.id,
        afterData: {
          category: asset.category,
          relatedEntityType: asset.relatedEntityType,
          relatedEntityId: asset.relatedEntityId,
          expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
        },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      return {
        mediaId: asset.id,
        signedUrl,
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      };
    }

    if (!asset.secureUrl) {
      throw new BadRequestError('Media asset does not have a downloadable URL.');
    }

    return {
      mediaId: asset.id,
      signedUrl: asset.secureUrl,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
  },

  async getSignedDownloadUrl(
    mediaId: string,
    auth: AuthContext,
    meta: ActorMeta,
  ): Promise<MediaSignedUrlResponse> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    if (isAssetConfidential(asset)) {
      const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
      let customerAllowed = false;
      if (asset.relatedEntityType === 'customer') {
        if (
          auth.permissions.includes('customer_documents.manage') ||
          auth.permissions.includes('customer_documents.read') ||
          auth.permissions.includes('customers.read')
        ) {
          const custScope = await resolveCustomerAccessScope(auth);
          await assertCanAccessCustomerId(custScope, asset.relatedEntityId);
          customerAllowed = true;
        }
      } else if (
        (asset.relatedEntityType === 'site' || asset.relatedEntityType === 'elevator') &&
        (auth.permissions.includes('sites.read') ||
          auth.permissions.includes('elevators.read') ||
          auth.permissions.includes('customers.read'))
      ) {
        const custScope = await resolveCustomerAccessScope(auth);
        if (custScope.isFullCustomerAdmin || custScope.isAccountant || custScope.isCustomerCare) {
          customerAllowed = true;
        }
      }
      const allowed =
        scope.isFullHrAdmin ||
        customerAllowed ||
        auth.permissions.includes('employee_documents.verify') ||
        asset.ownerUserId === auth.user.id ||
        (asset.relatedEntityType === 'employee' &&
          (asset.relatedEntityId === scope.ownEmployeeId ||
            scope.teamEmployeeIds.includes(asset.relatedEntityId))) ||
        (asset.relatedEntityType === 'candidate' && auth.permissions.includes('recruitment.read')) ||
        (asset.relatedEntityType === 'task' &&
          (auth.permissions.includes('tasks.assign') ||
            auth.permissions.includes('tasks.approve') ||
            auth.permissions.includes('tasks.read'))) ||
        ((asset.category === 'finance_document' ||
          ['finance', 'expense', 'finance_income', 'supplier_invoice', 'customer_payment', 'supplier_payment'].includes(
            asset.relatedEntityType,
          )) &&
          (auth.permissions.includes('finance.read') ||
            auth.permissions.includes('expenses.read') ||
            auth.permissions.includes('payments.read') ||
            auth.permissions.includes('finance.income.read') ||
            auth.permissions.includes('invoices.read')));

      if (!allowed) {
        throw new ForbiddenError('You do not have permission to access this confidential asset.');
      }

      const cfg = getValidatedCloudinaryConfig();
      cloudinary.config({
        cloud_name: cfg.cloudName,
        api_key: cfg.apiKey,
        api_secret: cfg.apiSecret,
        secure: true,
      });

      const expiresAtSeconds = Math.floor(Date.now() / 1000) + 300;
      const signedUrl = cloudinary.utils.private_download_url(
        asset.publicId,
        asset.format ?? '',
        {
          resource_type: asset.resourceType,
          type: asset.deliveryType === 'private' ? 'private' : 'authenticated',
          expires_at: expiresAtSeconds,
        },
      );

      await recordAuditEvent({
        actorUserId: meta.actorUserId,
        action: 'media.signed_url_issued',
        entityType: 'media_asset',
        entityId: asset.id,
        afterData: {
          category: asset.category,
          relatedEntityType: asset.relatedEntityType,
          relatedEntityId: asset.relatedEntityId,
          expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
        },
        ipAddress: meta.ipAddress,
        requestId: meta.requestId,
      });

      return {
        mediaId: asset.id,
        signedUrl,
        expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
      };
    }

    if (!asset.secureUrl) {
      throw new BadRequestError('Media asset does not have a downloadable URL.');
    }

    return {
      mediaId: asset.id,
      signedUrl: asset.secureUrl,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };
  },

  async deleteMediaAsset(mediaId: string, meta: ActorMeta, auth?: AuthContext): Promise<void> {
    const db = getDb();
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, mediaId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (!asset) {
      throw new NotFoundError('Media asset not found.');
    }

    if (auth) {
      const scope = await resolveHrAccessScope(auth, { requireEmployeeLookup: true });
      const canDelete =
        scope.isFullHrAdmin ||
        auth.permissions.includes('media.delete') ||
        auth.permissions.includes('employees.delete') ||
        auth.permissions.includes('employee_documents.verify') ||
        asset.ownerUserId === auth.user.id;
      if (!canDelete) {
        throw new ForbiddenError('You do not have permission to delete this media asset.');
      }
    }

    const env = getEnv();
    if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
      try {
        cloudinary.config({
          cloud_name: env.CLOUDINARY_CLOUD_NAME,
          api_key: env.CLOUDINARY_API_KEY,
          api_secret: env.CLOUDINARY_API_SECRET,
          secure: true,
        });
        await cloudinary.uploader.destroy(asset.publicId, {
          resource_type: asset.resourceType as 'image' | 'raw' | 'video',
          type: asset.deliveryType as 'upload' | 'private' | 'authenticated',
        });
      } catch (err) {
        getLogger().warn({ err, mediaId: asset.id }, 'Best-effort Cloudinary asset destroy failed');
      }
    }

    await db.update(mediaAssets).set({ deletedAt: new Date() }).where(eq(mediaAssets.id, mediaId));

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'media.delete',
      entityType: 'media_asset',
      entityId: mediaId,
      beforeData: {
        category: asset.category,
        relatedEntityType: asset.relatedEntityType,
        relatedEntityId: asset.relatedEntityId,
        publicId: asset.publicId,
      },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },
};
