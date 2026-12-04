const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function formatInr(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return INR_FORMATTER.format(Number.isFinite(num) ? num : 0);
}

export function formatStatusLabel(value: string): string {
  return value
    .split('_')
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
}

export function hasAnyPerm(
  hasPermission: (code?: string) => boolean,
  codes: string[],
): boolean {
  return codes.some((c) => hasPermission(c));
}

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
