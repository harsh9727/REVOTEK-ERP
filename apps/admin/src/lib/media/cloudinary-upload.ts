import {
  isImageUpload,
  MAX_IMAGE_UPLOAD_BYTES,
  type ConfirmMediaUploadInput,
  type MediaAssetItem,
  type MediaCategory,
  type MediaSignatureRequest,
  type MediaSignatureResponse,
  type MediaSignedUrlResponse,
} from '@revotek/shared';
import { apiGet, apiPost } from '@/lib/api/client';

export function validateUploadFile(file: File): string | null {
  if (isImageUpload(file.type || '', file.name) && file.size >= MAX_IMAGE_UPLOAD_BYTES) {
    return `Image size must be less than 500 KB (selected: ${Math.ceil(file.size / 1024)} KB).`;
  }
  return null;
}

export async function uploadFileViaSignedCloudinary(options: {
  file: File;
  category: MediaCategory;
  relatedEntityType: string;
  relatedEntityId: string;
}): Promise<MediaAssetItem> {
  const validationError = validateUploadFile(options.file);
  if (validationError) {
    throw new Error(validationError);
  }
  const sigRes = await apiPost<MediaSignatureResponse, MediaSignatureRequest>('/media/signature', {
    category: options.category,
    relatedEntityType: options.relatedEntityType,
    relatedEntityId: options.relatedEntityId,
    filename: options.file.name,
    mimeType: options.file.type || 'application/octet-stream',
    bytes: options.file.size,
  });

  const sig = sigRes.data;
  const formData = new FormData();
  formData.append('file', options.file);
  formData.append('api_key', sig.apiKey);
  formData.append('timestamp', String(sig.timestamp));
  formData.append('signature', sig.signature);
  formData.append('folder', sig.folder);
  formData.append('public_id', sig.publicId.replace(`${sig.folder}/`, ''));
  formData.append('type', sig.deliveryType);

  const cloudResponse = await fetch(sig.uploadUrl, {
    method: 'POST',
    body: formData,
  });

  if (!cloudResponse.ok) {
    throw new Error('Failed to upload file to Cloudinary');
  }

  const uploaded = (await cloudResponse.json()) as {
    public_id: string;
    resource_type: 'image' | 'raw' | 'video';
    secure_url?: string;
    format?: string;
    width?: number;
    height?: number;
    bytes: number;
  };

  const confirmRes = await apiPost<MediaAssetItem, ConfirmMediaUploadInput>('/media', {
    publicId: uploaded.public_id,
    resourceType: uploaded.resource_type,
    deliveryType: sig.deliveryType,
    secureUrl: uploaded.secure_url,
    format: uploaded.format,
    width: uploaded.width,
    height: uploaded.height,
    bytes: uploaded.bytes,
    originalFilename: options.file.name,
    mimeType: options.file.type || 'application/octet-stream',
    category: options.category,
    relatedEntityType: options.relatedEntityType,
    relatedEntityId: options.relatedEntityId,
  });

  return confirmRes.data;
}

export async function fetchMediaSignedUrl(mediaId: string): Promise<MediaSignedUrlResponse> {
  const res = await apiGet<MediaSignedUrlResponse>(`/media/${mediaId}/signed-url`);
  return res.data;
}

export async function fetchDocumentDownloadUrl(documentId: string): Promise<MediaSignedUrlResponse> {
  const res = await apiGet<MediaSignedUrlResponse>(`/hr/documents/${documentId}/download-url`);
  return res.data;
}
