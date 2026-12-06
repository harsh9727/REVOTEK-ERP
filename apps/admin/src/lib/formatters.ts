import { APP_CONSTANTS } from '@revotek/shared';

export const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export const INR_COMPACT_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

/** Format numeric amount in Indian Rupees (`₹`). */
export function formatInr(amount: number | string | null | undefined, decimals?: number): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  if (decimals !== undefined) {
    return `₹${safe.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }
  return INR_FORMATTER.format(safe);
}

/** Format a date or ISO timestamp using Indian locale and configured ERP timezone. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { timeZone: APP_CONSTANTS.timezone });
}

/** Format a date-time stamp using Indian locale and configured ERP timezone. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', { timeZone: APP_CONSTANTS.timezone });
}

/** Convert snake_case status strings into readable Title Case labels. */
export function formatStatusTitle(value: string): string {
  return value
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

/** Check whether the caller holds at least one of the specified permission codes. */
export function hasAnyPerm(
  hasPermission: (code?: string) => boolean,
  codes: readonly string[],
): boolean {
  return codes.some((c) => hasPermission(c));
}
