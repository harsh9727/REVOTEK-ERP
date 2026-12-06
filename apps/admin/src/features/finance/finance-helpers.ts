import { formatInr, formatStatusTitle, hasAnyPerm } from '@/lib/formatters';

export { formatInr, formatStatusTitle as formatStatusLabel, hasAnyPerm };

export function financeStatusBadgeVariant(
  status: string,
): 'default' | 'success' | 'warning' | 'destructive' | 'outline' {
  switch (status) {
    case 'approved':
    case 'paid':
    case 'fully_paid':
    case 'fully_received':
    case 'posted':
    case 'active':
    case 'confirmed':
      return 'success';
    case 'partially_paid':
    case 'partially_received':
    case 'partially_allocated':
    case 'pending':
    case 'pending_approval':
    case 'submitted':
    case 'warning_75':
      return 'warning';
    case 'rejected':
    case 'cancelled':
    case 'reversed':
    case 'overdue':
    case 'exceeded_100':
    case 'critical_90':
      return 'destructive';
    case 'draft':
    default:
      return 'outline';
  }
}
