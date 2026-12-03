import type { PurchaseRequestType, PurchaseReturnReason } from '@revotek/shared';
import { apiGetBlob } from '@/lib/api/client';

export const INR_CURRENCY = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatInr(value: number | string | null | undefined, decimals = 2): string {
  const num = Number(value ?? 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function hasAnyPerm(hasPermission: (p: string) => boolean, perms: string[]): boolean {
  return perms.some((p) => hasPermission(p));
}

export function statusBadgeVariant(
  status: string,
): 'success' | 'destructive' | 'warning' | 'outline' | 'secondary' {
  switch (status) {
    case 'approved':
    case 'completed':
    case 'received':
    case 'fully_responded':
    case 'closed':
    case 'paid':
    case 'verified':
    case 'selected':
    case 'acknowledged':
    case 'converted':
      return 'success';
    case 'rejected':
    case 'cancelled':
    case 'discrepancy':
    case 'expired':
    case 'not_selected':
    case 'exceeded_100':
      return 'destructive';
    case 'pending_approval':
    case 'pending_verification':
    case 'submitted':
    case 'awaiting_response':
    case 'partially_received':
    case 'partially_responded':
    case 'partially_converted':
    case 'partially_paid':
    case 'credit_note_pending':
    case 'warning_75':
    case 'critical_90':
      return 'warning';
    case 'sent':
    case 'sent_to_supplier':
    case 'dispatched':
    case 'in_progress':
    case 'revised':
      return 'secondary';
    default:
      return 'outline';
  }
}

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toUpperCase();
}

export const PR_TYPE_LABELS: Record<PurchaseRequestType, string> = {
  general_purchase: 'General Purchase',
  inventory_replenishment: 'Inventory Replenishment',
  project_purchase: 'Project Purchase',
  elevator_installation: 'Elevator Installation',
  amc_material_purchase: 'AMC Material Purchase',
  repair_breakdown: 'Repair / Breakdown',
  office_supplies: 'Office Supplies',
  tools_equipment: 'Tools & Equipment',
  emergency_purchase: 'Emergency Purchase',
};

export const RETURN_REASON_LABELS: Record<PurchaseReturnReason, string> = {
  damaged_material: 'Damaged Material',
  defective_product: 'Defective Product',
  wrong_item_delivered: 'Wrong Item Delivered',
  incorrect_quantity: 'Incorrect Quantity',
  quality_issue: 'Quality Issue',
  expired_material: 'Expired Material',
  other: 'Other',
};

export async function downloadPurchasePdf(url: string, fallbackName: string): Promise<void> {
  const file = await apiGetBlob(url);
  const blobUrl = URL.createObjectURL(file.blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = file.filename || `${fallbackName}.pdf`;
  a.click();
  URL.revokeObjectURL(blobUrl);
}

export function downloadCsvFile(
  filename: string,
  columns: Array<{ key: string; header: string }>,
  rows: Array<Record<string, string | number>>,
): void {
  const escape = (v: unknown) => {
    const str = String(v ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const headerLine = columns.map((c) => escape(c.header)).join(',');
  const bodyLines = rows.map((row) => columns.map((c) => escape(row[c.key])).join(','));
  const csv = [headerLine, ...bodyLines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
