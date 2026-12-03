import type {
  InventoryAdjustmentReason,
  InventoryIssueType,
  InventoryReturnCondition,
} from '@revotek/shared';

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

export function statusBadgeVariant(
  status: string,
): 'success' | 'destructive' | 'warning' | 'outline' | 'secondary' {
  switch (status) {
    case 'approved':
    case 'completed':
    case 'fully_received':
    case 'verified':
    case 'received':
    case 'acknowledged':
    case 'closed':
    case 'converted':
    case 'available':
    case 'in_stock':
    case 'installed':
      return 'success';
    case 'rejected':
    case 'cancelled':
    case 'expired':
    case 'damaged':
    case 'lost':
    case 'scrapped':
    case 'retired':
      return 'destructive';
    case 'pending_verification':
    case 'pending_approval':
    case 'requested':
    case 'partially_received':
    case 'partially_issued':
    case 'dispatched':
    case 'under_maintenance':
    case 'under_repair':
    case 'reserved':
      return 'warning';
    case 'assigned':
    case 'issued':
    case 'active':
      return 'secondary';
    default:
      return 'outline';
  }
}

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toUpperCase();
}

export const ISSUE_TYPE_LABELS: Record<InventoryIssueType, string> = {
  employee: 'Employee Issue',
  technician: 'Technician Issue',
  project: 'Project Installation',
  site: 'Customer Site',
  amc_service: 'AMC Service Visit',
  repair: 'Repair & Rectification',
  installation: 'New Installation',
  emergency_breakdown: 'Emergency Breakdown',
};

export const RETURN_CONDITION_LABELS: Record<InventoryReturnCondition, string> = {
  good: 'Good (Restockable)',
  damaged: 'Damaged (Quarantine)',
  defective: 'Defective',
  under_inspection: 'Under Inspection',
  scrap: 'Scrap / Write-off',
};

export const ADJUSTMENT_REASON_LABELS: Record<InventoryAdjustmentReason, string> = {
  physical_stock_difference: 'Physical Stock Difference',
  data_entry_correction: 'Data Entry Correction',
  damaged_material: 'Damaged Material',
  lost_material: 'Lost Material',
  expired_material: 'Expired Material',
  opening_stock_correction: 'Opening Stock Correction',
  other: 'Other Reason',
};

export function hasAnyPerm(
  hasPermission: (perm: string) => boolean,
  perms: string[],
): boolean {
  return perms.some((p) => hasPermission(p));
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
