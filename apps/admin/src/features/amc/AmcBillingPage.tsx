import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AMC_BILLING_MILESTONE_STATUSES,
  type AmcBillingMilestoneItem,
  type AmcBillingMilestoneStatus,
} from '@revotek/shared';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

const STATUS_BADGE: Record<AmcBillingMilestoneStatus, 'secondary' | 'warning' | 'success' | 'outline'> = {
  pending: 'warning',
  invoiced: 'outline',
  partially_paid: 'warning',
  paid: 'success',
  waived: 'secondary',
  cancelled: 'secondary',
};

export function AmcBillingPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 20,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortOrder: 'asc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const milestonesQuery = useQuery({
    queryKey: ['amc', 'billing-milestones', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<AmcBillingMilestoneItem[]>(
        '/amc/billing/milestones',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : 'all',
        },
        { signal },
      ),
  });

  const generateInvoiceMutation = useMutation({
    mutationFn: (milestoneId: string) =>
      apiPost(`/amc/billing/milestones/${milestoneId}/generate-invoice`, { issueImmediately: true }),
    onSuccess: () => {
      toast.success('Invoice Generated', 'Linked to commercial documents with GST breakdown.');
      void queryClient.invalidateQueries({ queryKey: ['amc'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error('Invoice generation failed', err.message),
  });

  const columns: DataTableColumn<AmcBillingMilestoneItem>[] = [
    { key: 'contractNumber', header: 'AMC #', render: (r) => <span className="font-mono text-xs font-semibold">{r.contractNumber}</span> },
    { key: 'customerName', header: 'Customer', render: (r) => r.customerName },
    {
      key: 'milestoneLabel',
      header: 'Milestone',
      render: (r) => (
        <div>
          <p className="font-medium">#{r.milestoneNumber} • {r.milestoneLabel}</p>
          <p className="text-xs text-muted-foreground">Due: {r.dueDate}</p>
        </div>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Total (incl. GST)',
      render: (r) => (
        <div>
          <p className="font-semibold">{INR.format(Number(r.totalAmount))}</p>
          <p className="text-xs text-muted-foreground">
            Base {INR.format(Number(r.amountBeforeTax))} + {r.taxRatePercent}%
          </p>
        </div>
      ),
    },
    {
      key: 'invoiceNumber',
      header: 'Invoice / Collected',
      render: (r) =>
        r.invoiceNumber ? (
          <div>
            <p className="font-mono text-xs font-semibold">{r.invoiceNumber}</p>
            <p className="text-xs text-emerald-700">Paid: {INR.format(Number(r.paidAmount))}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Not Invoiced</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<AmcBillingMilestoneItem>[] = hasPermission('amc.billing.manage')
    ? [
        {
          label: 'Generate Commercial Invoice',
          disabled: (r) => r.status !== 'pending' || Boolean(r.commercialDocumentId),
          onClick: (r) => generateInvoiceMutation.mutate(r.id),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Billing & Milestones"
        description="Scheduled AMC billing installments linked directly to commercial GST invoices and finance receipts."
      />

      <DataTable
        data={milestonesQuery.data?.data ?? []}
        columns={columns}
        isLoading={milestonesQuery.isLoading}
        isFetching={milestonesQuery.isFetching}
        isError={milestonesQuery.isError}
        errorMessage={milestonesQuery.error?.message}
        onRetry={() => void milestonesQuery.refetch()}
        onRefresh={() => void milestonesQuery.refetch()}
        totalItems={milestonesQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        filterConfig={
          [
            {
              key: 'status',
              label: 'Billing Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: AMC_BILLING_MILESTONE_STATUSES.map((s) => ({
                value: s,
                label: s.replace(/_/g, ' ').toUpperCase(),
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        crudActions={{ extraActions: rowActions }}
        exportFilename="revotek-amc-billing"
      />
    </div>
  );
}
