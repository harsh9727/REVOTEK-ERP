import {
  DOCUMENT_ALLOWED_EXTENSION_LIST,
  DOCUMENT_UPLOAD_MIME_TYPES,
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
import { apiGet, apiPost } from '@/lib/api/client';

const ALLOWED_EXTENSIONS_SET = new Set<string>(DOCUMENT_ALLOWED_EXTENSION_LIST);
const ALLOWED_MIMES_SET = new Set<string>(DOCUMENT_UPLOAD_MIME_TYPES);

export function validateUploadFile(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

  if (ext && !ALLOWED_EXTENSIONS_SET.has(ext) && file.type && !ALLOWED_MIMES_SET.has(file.type)) {
    return `Unsupported file type '${ext || file.type}'. Allowed: PDF, DOC, DOCX, XLS, XLSX, CSV, JPG, PNG, WEBP.`;
  }
  if (isImageUpload(file.type || '', file.name) && file.size >= MAX_IMAGE_UPLOAD_BYTES) {
    return `Image size must be less than 500 KB (selected: ${Math.ceil(file.size / 1024)} KB).`;
  }
  if (file.size > MAX_DOCUMENT_UPLOAD_BYTES) {
    return `Document exceeds 10 MB limit (selected: ${(file.size / (1024 * 1024)).toFixed(1)} MB).`;
  }
  return null;
}

export async function computeFileSha256(file: File): Promise<string | undefined> {
  try {
    if (typeof window === 'undefined' || !window.crypto?.subtle) return undefined;
    const buffer = await file.arrayBuffer();
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return undefined;
  }
}

export async function uploadFileViaSignedCloudinaryWithProgress(options: {
  file: File;
  category: MediaCategory;
  relatedEntityType: string;
  relatedEntityId: string;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}): Promise<MediaAssetItem> {
  const validationError = validateUploadFile(options.file);
  if (validationError) {
    throw new Error(validationError);
  }
  if (options.signal?.aborted) {
    throw new Error('Upload cancelled');
  }

  options.onProgress?.(5);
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
  if (sig.allowedFormats) {
    formData.append('allowed_formats', sig.allowedFormats);
  }

  const uploaded = await new Promise<{
    public_id: string;
    resource_type: 'image' | 'raw' | 'video';
    secure_url?: string;
    format?: string;
    width?: number;
    height?: number;
    bytes: number;
  }>((resolve, reject) => {
    if (typeof XMLHttpRequest === 'undefined') {
      fetch(sig.uploadUrl, { method: 'POST', body: formData, signal: options.signal })
        .then(async (res) => {
          if (!res.ok) throw new Error('Failed to upload file to Cloudinary');
          return res.json();
        })
        .then(resolve)
        .catch(reject);
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', sig.uploadUrl);
    if (options.signal) {
      const abortHandler = () => {
        xhr.abort();
        reject(new Error('Upload cancelled'));
      };
      options.signal.addEventListener('abort', abortHandler, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(92, Math.max(10, Math.round((evt.loaded / evt.total) * 90)));
        options.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid response from Cloudinary'));
        }
      } else {
        reject(new Error(`Cloudinary upload failed (${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading file'));
    xhr.send(formData);
  });

  options.onProgress?.(95);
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

  options.onProgress?.(100);
  return confirmRes.data;
}

export async function uploadFileViaSignedCloudinary(options: {
  file: File;
  category: MediaCategory;
  relatedEntityType: string;
  relatedEntityId: string;
}): Promise<MediaAssetItem> {
  return uploadFileViaSignedCloudinaryWithProgress(options);
}

export async function fetchMediaSignedUrl(mediaId: string): Promise<MediaSignedUrlResponse> {
  const res = await apiGet<MediaSignedUrlResponse>(`/media/${mediaId}/signed-url`);
  return res.data;
}

export async function fetchDocumentDownloadUrl(documentId: string): Promise<MediaSignedUrlResponse> {
  const res = await apiGet<MediaSignedUrlResponse>(`/hr/documents/${documentId}/download-url`);
  return res.data;
}

export async function fetchCustomerDocumentDownloadUrl(docId: string): Promise<MediaSignedUrlResponse> {
  const res = await apiGet<MediaSignedUrlResponse>(`/customers/documents/${docId}/download-url`);
  return res.data;
}

export async function fetchDmsDocumentDownloadUrl(
  docId: string,
  versionId?: string,
): Promise<MediaSignedUrlResponse & { fileName: string; mimeType: string; canPrint: boolean }> {
  const url = versionId
    ? `/dms/documents/${docId}/versions/${versionId}/download-url`
    : `/dms/documents/${docId}/download-url`;
  const res = await apiGet<
    MediaSignedUrlResponse & { fileName: string; mimeType: string; canPrint: boolean }
  >(url);
  return res.data;
}
