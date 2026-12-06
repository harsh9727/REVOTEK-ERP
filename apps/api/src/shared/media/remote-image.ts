import { getEnv } from '../../config/env.js';

/**
 * Fetch an image asset safely from HTTPS with strict Cloudinary cloud origin verification
 * when configured, a 2.5s timeout, MIME check, and 2 MB cap.
 */
export async function fetchImageBufferSafely(url: string | null | undefined): Promise<Buffer | null> {
  if (!url || !url.startsWith('https://')) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.startsWith('169.254.')
  ) {
    return null;
  }

  const env = getEnv();
  if (env.CLOUDINARY_CLOUD_NAME) {
    const allowedPrefix = `https://res.cloudinary.com/${env.CLOUDINARY_CLOUD_NAME}/`;
    if (!url.startsWith(allowedPrefix)) {
      return null;
    }
  } else if (host !== 'res.cloudinary.com') {
    return null;
  }

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) return null;
    const arr = await response.arrayBuffer();
    if (arr.byteLength === 0 || arr.byteLength > 2 * 1024 * 1024) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  }
}
