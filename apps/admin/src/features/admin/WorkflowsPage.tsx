import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createWorkflowSchema,
  type ApprovalWorkflowItem,
  type CreateWorkflowInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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

export function WorkflowsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<ApprovalWorkflowItem | null>(null);
  const deleteState = useConfirmDeleteState<ApprovalWorkflowItem>({
    buildUrl: (r) => `/admin/workflows/${r.id}`,
    invalidateKeys: [['admin', 'workflows']],
    successTitle: 'Workflow rule deleted',
  });

  const workflowsQuery = useQuery({
    queryKey: ['admin', 'workflows'],
    queryFn: () => apiGet<ApprovalWorkflowItem[]>('/admin/workflows'),
  });

  const form = useForm<CreateWorkflowInput>({
    resolver: zodResolver(createWorkflowSchema),
    defaultValues: {
      workflowCode: '',
      moduleName: 'Purchase Management',
      workflowName: '',
      approverRoleCode: 'inventory_manager',
      minAmountThreshold: 0,
      description: '',
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateWorkflowInput) => apiPost('/admin/workflows', payload),
    onSuccess: () => {
      toast.success('Approval workflow created');
      setOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiPatch(`/admin/workflows/${id}`, { isActive }),
    onSuccess: () => {
      toast.success('Workflow status updated');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<ApprovalWorkflowItem>[] = [
    { key: 'workflowCode', header: 'Code', exportValue: (r) => r.workflowCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.workflowCode}</span> },
    { key: 'moduleName', header: 'Module', exportValue: (r) => r.moduleName, render: (r) => r.moduleName },
    { key: 'workflowName', header: 'Rule Name', exportValue: (r) => r.workflowName, render: (r) => <span className="font-medium">{r.workflowName}</span> },
    { key: 'approverRoleCode', header: 'Approver Role', exportValue: (r) => r.approverRoleCode, render: (r) => <Badge variant="outline">{r.approverRoleCode}</Badge> },
    { key: 'minAmountThreshold', header: 'Min Threshold', exportValue: (r) => r.minAmountThreshold, render: (r) => <span className="font-mono text-xs">₹{Number(r.minAmountThreshold).toLocaleString('en-IN')}</span> },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Disabled'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Disabled'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Workflows"
        description="Define multi-department approval thresholds for Purchase Orders, Expenses, Estimates, and Leave."
        actions={
          hasPermission('workflows.update') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Workflow Rule
            </Button>
          ) : null
        }
      />

      <DataTable
        data={workflowsQuery.data?.data ?? []}
        columns={columns}
        isLoading={workflowsQuery.isLoading}
        isError={workflowsQuery.isError}
        errorMessage={workflowsQuery.error?.message}
        onRetry={() => void workflowsQuery.refetch()}
        onRefresh={() => void workflowsQuery.refetch()}
        exportFilename="revotek-approval-workflows"
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => toggleMutation.mutate({ id: r.id, isActive: !r.isActive }),
          canEdit: hasPermission('workflows.update'),
          editTooltip: 'Toggle Active / Disabled',
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('workflows.update'),
        }}
        emptyTitle="No approval rules defined"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Approval Workflow</DialogTitle>
            <DialogDescription>Configure role-based approval rules and monetary thresholds.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="workflowCode" label="Workflow Code" required placeholder="WF-PO-HIGH" />
              <TextInputField control={form.control} name="moduleName" label="Module" required />
            </div>
            <TextInputField control={form.control} name="workflowName" label="Rule Name" required placeholder="High-Value PO Approval" />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="approverRoleCode" label="Approver Role Code" required />
              <TextInputField control={form.control} name="minAmountThreshold" label="Threshold (INR)" type="number" required />
            </div>
            <TextInputField control={form.control} name="description" label="Description" />
            <CheckboxField control={form.control} name="isActive" label="Workflow Enabled" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Rule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.workflowName ?? 'Approval Workflow'}
        subtitle={viewing ? `${viewing.workflowCode} • ${viewing.moduleName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={viewing.isActive ? 'success' : 'secondary'}>
              {viewing.isActive ? 'Active' : 'Disabled'}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Rule Configuration',
                  fields: [
                    { label: 'Workflow Code', value: viewing.workflowCode },
                    { label: 'Module', value: viewing.moduleName },
                    { label: 'Approver Role', value: viewing.approverRoleCode },
                    {
                      label: 'Min Threshold',
                      value: `₹${Number(viewing.minAmountThreshold).toLocaleString('en-IN')}`,
                    },
                    { label: 'Description', value: viewing.description, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="approval workflow rule"
        recordLabel={deleteState.target?.workflowName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
