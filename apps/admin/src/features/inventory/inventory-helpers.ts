import type {
  InventoryAdjustmentReason,
  InventoryIssueType,
  InventoryReturnCondition,
} from '@revotek/shared';
import { exportRowsToCsv } from '@/lib/export/table-export';
import { formatInr, hasAnyPerm, INR_COMPACT_FORMATTER } from '@/lib/formatters';

export { formatInr, hasAnyPerm, INR_COMPACT_FORMATTER as INR_CURRENCY };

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

export function downloadCsvFile(
  filename: string,
  columns: Array<{ key: string; header: string }>,
  rows: Array<Record<string, string | number>>,
): void {
  exportRowsToCsv<Record<string, string | number>>(
    filename,
    columns.map((c) => ({
      key: c.key,
      header: c.header,
      getValue: (row) => row[c.key],
    })),
    rows,
  );
}
