import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createWorkflowSchema,
  updateWorkflowSchema,
  type ApprovalWorkflowItem,
  type CreateWorkflowInput,
  type RoleListItem,
  type UpdateWorkflowInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

const MODULE_OPTIONS = [
  { label: 'Purchase Management', value: 'Purchase Management' },
  { label: 'Finance Management', value: 'Finance Management' },
  { label: 'HR Management', value: 'HR Management' },
  { label: 'Leave & Attendance', value: 'Leave & Attendance' },
  { label: 'Payroll Management', value: 'Payroll Management' },
  { label: 'CRM & Sales', value: 'CRM & Sales' },
  { label: 'AMC & Contracts', value: 'AMC & Contracts' },
  { label: 'Inventory Management', value: 'Inventory Management' },
  { label: 'Administration', value: 'Administration' },
];

export function WorkflowsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApprovalWorkflowItem | null>(null);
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

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    enabled: hasPermission('roles.read') || hasPermission('workflows.update'),
    queryFn: () => apiGet<RoleListItem[]>('/roles'),
  });

  const roleOptions = React.useMemo(() => {
    const roles = rolesQuery.data?.data ?? [];
    if (roles.length > 0) {
      return roles.map((r) => ({ label: `${r.name} (${r.code})`, value: r.code }));
    }
    return [
      { label: 'CEO / Super Admin (ceo_super_admin)', value: 'ceo_super_admin' },
      { label: 'Inventory Manager (inventory_manager)', value: 'inventory_manager' },
      { label: 'Finance Manager (finance_manager)', value: 'finance_manager' },
      { label: 'HR Manager (hr_manager)', value: 'hr_manager' },
    ];
  }, [rolesQuery.data]);

  const form = useForm<CreateWorkflowInput>({
    resolver: zodResolver(createWorkflowSchema) as Resolver<CreateWorkflowInput>,
    defaultValues: {
      workflowCode: '',
      moduleName: 'Purchase Management',
      workflowName: '',
      approverRoleCode: 'inventory_manager',
      minAmountThreshold: 0,
      maxAmountThreshold: null,
      stepOrder: 1,
      description: '',
      isActive: true,
    },
  });

  const editForm = useForm<UpdateWorkflowInput>({
    resolver: zodResolver(updateWorkflowSchema) as Resolver<UpdateWorkflowInput>,
    defaultValues: {
      moduleName: 'Purchase Management',
      workflowName: '',
      approverRoleCode: 'inventory_manager',
      minAmountThreshold: 0,
      maxAmountThreshold: null,
      stepOrder: 1,
      description: '',
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (editing) {
      editForm.reset({
        moduleName: editing.moduleName,
        workflowName: editing.workflowName,
        approverRoleCode: editing.approverRoleCode,
        minAmountThreshold: Number(editing.minAmountThreshold ?? 0),
        maxAmountThreshold:
          editing.maxAmountThreshold !== null && editing.maxAmountThreshold !== undefined
            ? Number(editing.maxAmountThreshold)
            : null,
        stepOrder: editing.stepOrder ?? 1,
        description: editing.description ?? '',
        isActive: editing.isActive,
      });
    }
  }, [editing, editForm]);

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

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateWorkflowInput }) =>
      apiPatch(`/admin/workflows/${id}`, payload),
    onSuccess: () => {
      toast.success('Approval workflow updated');
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'workflows'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const columns: DataTableColumn<ApprovalWorkflowItem>[] = [
    {
      key: 'workflowCode',
      header: 'Code',
      exportValue: (r) => r.workflowCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.workflowCode}</span>,
    },
    {
      key: 'moduleName',
      header: 'Module',
      exportValue: (r) => r.moduleName,
      render: (r) => r.moduleName,
    },
    {
      key: 'workflowName',
      header: 'Rule Name',
      exportValue: (r) => r.workflowName,
      render: (r) => (
        <div>
          <p className="font-medium">{r.workflowName}</p>
          {r.stepOrder ? (
            <p className="text-[11px] text-muted-foreground">Step {r.stepOrder}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'approverRoleCode',
      header: 'Approver Role',
      exportValue: (r) => r.approverRoleCode,
      render: (r) => <Badge variant="outline">{r.approverRoleCode}</Badge>,
    },
    {
      key: 'minAmountThreshold',
      header: 'Threshold Range (INR)',
      exportValue: (r) => r.minAmountThreshold,
      render: (r) => (
        <span className="font-mono text-xs">
          ₹{Number(r.minAmountThreshold).toLocaleString('en-IN')}
          {r.maxAmountThreshold
            ? ` – ₹${Number(r.maxAmountThreshold).toLocaleString('en-IN')}`
            : '+'}
        </span>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isActive ? 'Active' : 'Disabled'),
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'secondary'}>
          {r.isActive ? 'Active' : 'Disabled'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approval Workflows"
        description="Define multi-step approval hierarchies and monetary thresholds for Purchase Orders, Expenses, Estimates, and Access Requests."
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
          onEdit: (r) => setEditing(r),
          canEdit: hasPermission('workflows.update'),
          editTooltip: 'Edit Workflow Rule',
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('workflows.update'),
          extraActions: hasPermission('workflows.update')
            ? [
                {
                  label: 'Enable Rule',
                  onClick: (r) =>
                    updateMutation.mutate({ id: r.id, payload: { isActive: true } }),
                  disabled: (r) => r.isActive,
                },
                {
                  label: 'Disable Rule',
                  onClick: (r) =>
                    updateMutation.mutate({ id: r.id, payload: { isActive: false } }),
                  disabled: (r) => !r.isActive,
                },
              ]
            : [],
        }}
        emptyTitle="No approval rules defined"
      />

      {/* Create Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Approval Workflow</DialogTitle>
            <DialogDescription>Configure role-based approval rules and monetary thresholds.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="workflowCode" label="Workflow Code" required placeholder="WF-PO-HIGH" />
              <SelectField control={form.control} name="moduleName" label="Module" options={MODULE_OPTIONS} required />
            </div>
            <TextInputField control={form.control} name="workflowName" label="Rule Name" required placeholder="High-Value PO Approval" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={form.control} name="approverRoleCode" label="Approver Role" options={roleOptions} required />
              <TextInputField control={form.control} name="stepOrder" label="Step Order" type="number" />
              <TextInputField control={form.control} name="minAmountThreshold" label="Min Threshold (INR)" type="number" required />
              <TextInputField control={form.control} name="maxAmountThreshold" label="Max Threshold (Optional)" type="number" />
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

      {/* Edit Dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit Workflow: {editing?.workflowCode}</DialogTitle>
            <DialogDescription>Update threshold limits, approver role, step order, and active state.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={editForm.handleSubmit((vals) => {
              if (!editing) return;
              updateMutation.mutate({ id: editing.id, payload: vals });
            })}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField control={editForm.control} name="moduleName" label="Module" options={MODULE_OPTIONS} required />
              <TextInputField control={editForm.control} name="stepOrder" label="Step Order" type="number" />
            </div>
            <TextInputField control={editForm.control} name="workflowName" label="Rule Name" required />
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField control={editForm.control} name="approverRoleCode" label="Approver Role" options={roleOptions} required />
              <TextInputField control={editForm.control} name="minAmountThreshold" label="Min Threshold (INR)" type="number" required />
              <TextInputField control={editForm.control} name="maxAmountThreshold" label="Max Threshold" type="number" />
            </div>
            <TextInputField control={editForm.control} name="description" label="Description" />
            <CheckboxField control={editForm.control} name="isActive" label="Workflow Enabled" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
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
                    { label: 'Step Order', value: String(viewing.stepOrder ?? 1) },
                    {
                      label: 'Min Threshold',
                      value: `₹${Number(viewing.minAmountThreshold).toLocaleString('en-IN')}`,
                    },
                    {
                      label: 'Max Threshold',
                      value: viewing.maxAmountThreshold
                        ? `₹${Number(viewing.maxAmountThreshold).toLocaleString('en-IN')}`
                        : 'No upper limit',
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
