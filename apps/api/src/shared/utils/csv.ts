/**
 * Escape a value for RFC-4180 CSV output and guard against spreadsheet formula injection.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Sanitize untrusted filenames / query segments before interpolating into Content-Disposition headers.
 */
export function sanitizeDownloadFilename(raw: string | null | undefined, fallback = 'download'): string {
  const cleaned = String(raw ?? '')
    .replace(/[\r\n\0"\\/:*?<>|]/g, '-')
    .replace(/\.\.+/g, '.')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}
