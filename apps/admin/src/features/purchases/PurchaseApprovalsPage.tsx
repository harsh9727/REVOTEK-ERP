import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APPROVAL_DECISIONS, type PurchaseApprovalRecord } from '@revotek/shared';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatInr, formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './purchase-helpers';

export function PurchaseApprovalsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [selected, setSelected] = React.useState<PurchaseApprovalRecord | null>(null);
  const [comments, setComments] = React.useState('');
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    decision: 'pending',
    entityType: 'all',
  });

  const approvalsQuery = useQuery({
    queryKey: ['purchases', 'approvals', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<PurchaseApprovalRecord[]>(
        '/purchases/approvals',
        {
          decision:
            typeof filterValues.decision === 'string' && filterValues.decision !== 'all'
              ? filterValues.decision
              : undefined,
          entityType:
            typeof filterValues.entityType === 'string' && filterValues.entityType !== 'all'
              ? filterValues.entityType
              : undefined,
        },
        { signal },
      ),
  });

  const decideMutation = useMutation({
    mutationFn: ({
      id,
      decision,
    }: {
      id: string;
      decision: 'approved' | 'rejected' | 'sent_back';
    }) => apiPost(`/purchases/approvals/${id}/decision`, { decision, comments }),
    onSuccess: (_, vars) => {
      toast.success(`Approval ${vars.decision.replace('_', ' ')}`);
      setSelected(null);
      setComments('');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const canAct = hasAnyPerm(hasPermission, [
    'purchases.approve',
    'purchase.request.approve',
    'purchase.order.approve',
  ]);

  const columns: DataTableColumn<PurchaseApprovalRecord>[] = [
    {
      key: 'referenceNumber',
      header: 'Document #',
      exportValue: (r) => r.referenceNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.referenceNumber}</span>,
    },
    {
      key: 'entityType',
      header: 'Type',
      exportValue: (r) => r.entityType,
      render: (r) => <span className="text-xs font-medium">{formatStatusLabel(r.entityType)}</span>,
    },
    {
      key: 'level',
      header: 'Level / Role',
      exportValue: (r) => `L${r.level} (${r.approverRoleCode})`,
      render: (r) => (
        <span className="text-xs">
          Level {r.level} • <span className="font-mono">{r.approverRoleCode}</span>
        </span>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department',
      exportValue: (r) => r.departmentName ?? '—',
      render: (r) => r.departmentName || 'General',
    },
    {
      key: 'amount',
      header: 'Amount (INR)',
      exportValue: (r) => r.amount ?? '0',
      render: (r) => <span className="font-mono text-xs">{r.amount ? formatInr(r.amount) : '—'}</span>,
    },
    {
      key: 'decision',
      header: 'Decision',
      exportValue: (r) => formatStatusLabel(r.decision),
      render: (r) => <Badge variant={statusBadgeVariant(r.decision)}>{formatStatusLabel(r.decision)}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Approvals"
        description="Multi-level purchase authorization queue for Requisitions, Purchase Orders, Returns, and Budgets."
      />

      <DataTable
        data={approvalsQuery.data?.data ?? []}
        columns={columns}
        isLoading={approvalsQuery.isLoading}
        isFetching={approvalsQuery.isFetching}
        isError={approvalsQuery.isError}
        errorMessage={approvalsQuery.error?.message}
        onRetry={() => void approvalsQuery.refetch()}
        onRefresh={() => void approvalsQuery.refetch()}
        searchPlaceholder="Search document #, role, department..."
        filterConfig={
          [
            {
              key: 'decision',
              label: 'Decision',
              type: 'select',
              allLabel: 'All Decisions',
              options: APPROVAL_DECISIONS.map((d) => ({ value: d, label: formatStatusLabel(d) })),
            },
            {
              key: 'entityType',
              label: 'Document Type',
              type: 'select',
              allLabel: 'All Types',
              options: [
                { value: 'purchase_request', label: 'Purchase Request' },
                { value: 'purchase_order', label: 'Purchase Order' },
                { value: 'purchase_return', label: 'Purchase Return' },
              ],
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        rowActions={[
          {
            label: 'Review & Decide',
            onClick: (r) => {
              setSelected(r);
              setComments('');
            },
            disabled: (r) => !(canAct && r.decision === 'pending'),
          },
        ]}
        exportFilename="revotek-purchase-approvals"
        emptyTitle="No approval tasks found"
        emptyDescription="Pending Purchase Requests and Purchase Orders appear here automatically for authorized approvers."
      />

      <Dialog open={Boolean(selected)} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Review Approval — {selected?.referenceNumber}</DialogTitle>
            <DialogDescription>
              {selected
                ? `${formatStatusLabel(selected.entityType)} | Level ${selected.level} (${selected.approverRoleCode}) | Amount: ${selected.amount ? formatInr(selected.amount) : 'N/A'}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="block text-xs font-medium text-muted-foreground">Approval Comments</label>
            <textarea
              className="w-full rounded-md border bg-background p-2.5 text-sm"
              rows={3}
              placeholder="Justification, budget remarks, or revision notes..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
            />
          </div>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={decideMutation.isPending}
              onClick={() => decideMutation.mutate({ id: selected!.id, decision: 'sent_back' })}
            >
              <RotateCcw className="mr-1.5 h-4 w-4" /> Send Back
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={decideMutation.isPending}
              onClick={() => decideMutation.mutate({ id: selected!.id, decision: 'rejected' })}
            >
              <XCircle className="mr-1.5 h-4 w-4" /> Reject
            </Button>
            <Button
              type="button"
              disabled={decideMutation.isPending}
              onClick={() => decideMutation.mutate({ id: selected!.id, decision: 'approved' })}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
