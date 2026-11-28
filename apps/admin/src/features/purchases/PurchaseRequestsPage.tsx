import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseRequestSchema,
  type CreatePurchaseRequestInput,
  type DepartmentItem,
  type PurchaseRequestItem,
  type PurchaseRequestStatus,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const PR_BADGE: Record<PurchaseRequestStatus, 'outline' | 'warning' | 'success' | 'destructive' | 'secondary'> = {
  draft: 'outline',
  pending_approval: 'warning',
  approved: 'success',
  rejected: 'destructive',
  converted: 'secondary',
};

export function PurchaseRequestsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const requestsQuery = useQuery({
    queryKey: ['purchases', 'requests'],
    queryFn: () => apiGet<PurchaseRequestItem[]>('/purchases/requests'),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const departments = React.useMemo(
    () => departmentsQuery.data?.data ?? [],
    [departmentsQuery.data],
  );

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreatePurchaseRequestInput>({
    resolver: zodResolver(createPurchaseRequestSchema),
    defaultValues: {
      requestedDate: today,
      requiredByDate: today,
      departmentId: null,
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePurchaseRequestInput) => apiPost('/purchases/requests', payload),
    onSuccess: () => {
      toast.success('Purchase request submitted');
      setOpen(false);
      form.reset({ requestedDate: today, requiredByDate: today, departmentId: null, notes: '' });
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'requests'] });
    },
    onError: (err) => toast.error('Submission failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      apiPatch(`/purchases/requests/${id}/decision`, { status }),
    onSuccess: () => {
      toast.success('Purchase request updated');
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'requests'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const columns: DataTableColumn<PurchaseRequestItem>[] = [
    { key: 'requestNumber', header: 'PR #', exportValue: (r) => r.requestNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.requestNumber}</span> },
    { key: 'departmentName', header: 'Department', exportValue: (r) => r.departmentName ?? '', render: (r) => r.departmentName || 'General' },
    { key: 'requestedDate', header: 'Requested Date', exportValue: (r) => r.requestedDate, render: (r) => <span className="font-mono text-xs">{r.requestedDate}</span> },
    { key: 'requiredByDate', header: 'Required By', exportValue: (r) => r.requiredByDate, render: (r) => <span className="font-mono text-xs">{r.requiredByDate}</span> },
    { key: 'notes', header: 'Requirement Summary', exportValue: (r) => r.notes, render: (r) => r.notes },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={PR_BADGE[r.status]}>{r.status.replace('_', ' ').toUpperCase()}</Badge> },
  ];

  const rowActions: DataTableRowAction<PurchaseRequestItem>[] = hasPermission('purchases.approve')
    ? [
        {
          label: 'Approve Request',
          disabled: (r) => r.status !== 'pending_approval',
          onClick: (r) => decideMutation.mutate({ id: r.id, status: 'approved' }),
        },
        {
          label: 'Reject Request',
          destructive: true,
          disabled: (r) => r.status !== 'pending_approval',
          onClick: (r) => decideMutation.mutate({ id: r.id, status: 'rejected' }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Requests"
        description="Track material requisition requests from service, installation, and warehouse teams."
        actions={
          hasPermission('purchases.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Purchase Request
            </Button>
          ) : null
        }
      />

      <DataTable
        data={requestsQuery.data?.data ?? []}
        columns={columns}
        isLoading={requestsQuery.isLoading}
        isError={requestsQuery.isError}
        errorMessage={requestsQuery.error?.message}
        onRetry={() => void requestsQuery.refetch()}
        onRefresh={() => void requestsQuery.refetch()}
        exportFilename="revotek-purchase-requests"
        rowActions={rowActions}
        emptyTitle="No purchase requests"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New Purchase Request</DialogTitle>
            <DialogDescription>Submit an internal requisition for spare parts or materials.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="requestedDate" label="Request Date" required />
              <DatePickerField control={form.control} name="requiredByDate" label="Required By" required />
            </div>
            <SelectField
              control={form.control}
              name="departmentId"
              label="Requesting Department"
              options={departments.map((d) => ({ value: d.id, label: d.name }))}
            />
            <TextInputField
              control={form.control}
              name="notes"
              label="Material Requirements"
              required
              placeholder="e.g., 4x 10HP Gearless Traction Motors for Horizon Towers project"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Submit Request</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
