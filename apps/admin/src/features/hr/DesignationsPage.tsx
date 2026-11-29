import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createDesignationSchema,
  type CreateDesignationInput,
  type DepartmentItem,
  type DesignationItem,
  type UpdateDesignationInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import {
  CheckboxField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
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

export function DesignationsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<DesignationItem | null>(null);
  const [archiving, setArchiving] = React.useState<DesignationItem | null>(null);

  const designationsQuery = useQuery({
    queryKey: ['hr', 'designations'],
    queryFn: () => apiGet<DesignationItem[]>('/hr/designations'),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const form = useForm<CreateDesignationInput>({
    resolver: zodResolver(createDesignationSchema),
    defaultValues: {
      code: '',
      name: '',
      departmentId: null,
      reportingManagerDesignationId: null,
      level: 1,
      description: '',
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        code: editing.code,
        name: editing.name,
        departmentId: editing.departmentId,
        reportingManagerDesignationId: editing.reportingManagerDesignationId,
        level: editing.level,
        description: editing.description ?? '',
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        code: '',
        name: '',
        departmentId: null,
        reportingManagerDesignationId: null,
        level: 1,
        description: '',
        isActive: true,
      });
    }
  }, [editing, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateDesignationInput) =>
      editing
        ? apiPatch<DesignationItem, UpdateDesignationInput>(`/hr/designations/${editing.id}`, payload)
        : apiPost<DesignationItem, CreateDesignationInput>('/hr/designations', payload),
    onSuccess: () => {
      toast.success(editing ? 'Designation updated' : 'Designation created');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'designations'] });
    },
    onError: (err) => toast.error('Operation failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/designations/${id}/archive`),
    onSuccess: () => {
      toast.success('Designation archived');
      setArchiving(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'designations'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const columns: DataTableColumn<DesignationItem>[] = [
    {
      key: 'code',
      header: 'Code',
      sortable: true,
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Designation',
      sortable: true,
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'departmentName',
      header: 'Department',
      exportValue: (r) => r.departmentName ?? '',
      render: (r) => r.departmentName ?? 'All Departments',
    },
    {
      key: 'reportingManagerDesignationName',
      header: 'Reports To',
      exportValue: (r) => r.reportingManagerDesignationName ?? '',
      render: (r) => r.reportingManagerDesignationName ?? 'Executive / Top',
    },
    {
      key: 'level',
      header: 'Level',
      sortable: true,
      exportValue: (r) => r.level,
      render: (r) => <Badge variant="outline">L{r.level}</Badge>,
    },
    {
      key: 'employeeCount',
      header: 'Staff',
      exportValue: (r) => r.employeeCount,
      render: (r) => r.employeeCount,
    },
    {
      key: 'isActive',
      header: 'Status',
      exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'),
      render: (r) => (
        <Badge variant={r.isActive ? 'success' : 'secondary'}>
          {r.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<DesignationItem>[] = [
    {
      label: 'Edit',
      disabled: () => !hasPermission('designations.update'),
      onClick: (r) => {
        setEditing(r);
        setDialogOpen(true);
      },
    },
    {
      label: 'Archive',
      destructive: true,
      disabled: () => !hasPermission('designations.delete'),
      onClick: (r) => setArchiving(r),
    },
  ];

  const designations = designationsQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Designations"
        description="Define job roles, organizational levels, department mappings, and reporting hierarchy."
        actions={
          hasPermission('designations.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Designation
            </Button>
          ) : null
        }
      />

      <DataTable
        data={designations}
        columns={columns}
        isLoading={designationsQuery.isLoading}
        isError={designationsQuery.isError}
        errorMessage={designationsQuery.error?.message}
        onRetry={() => void designationsQuery.refetch()}
        onRefresh={() => void designationsQuery.refetch()}
        rowActions={rowActions}
        exportFilename="revotek-designations"
      />

      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Designation' : 'Create Designation'}</DialogTitle>
            <DialogDescription>Configure role code, reporting designation, and level.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <TextInputField control={form.control} name="code" label="Code" required placeholder="ELV-TECH" />
            <TextInputField control={form.control} name="name" label="Title" required placeholder="Senior Elevator Technician" />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department"
              options={[
                { value: '', label: 'All Departments' },
                ...(departmentsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <SelectField
              control={form.control}
              name="reportingManagerDesignationId"
              label="Reporting Manager Designation"
              options={[
                { value: '', label: 'None / Top Level' },
                ...designations
                  .filter((d) => d.id !== editing?.id)
                  .map((d) => ({ value: d.id, label: `${d.code} - ${d.name}` })),
              ]}
            />
            <TextInputField control={form.control} name="level" label="Hierarchy Level (1 = highest)" type="number" required />
            <TextareaField control={form.control} name="description" label="Description" />
            <CheckboxField control={form.control} name="isActive" label="Designation is active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        title="Archive Designation?"
        description={`Archive '${archiving?.name}'? Designations currently held by employees cannot be archived.`}
        variant="destructive"
        confirmLabel="Archive"
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiving) archiveMutation.mutate(archiving.id);
        }}
      />
    </div>
  );
}
