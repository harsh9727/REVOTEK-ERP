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
    defaultValues: { code: '', name: '', departmentId: null, level: 1, description: '', isActive: true },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        code: editing.code,
        name: editing.name,
        departmentId: editing.departmentId,
        level: editing.level,
        description: editing.description ?? '',
        isActive: editing.isActive,
      });
    } else {
      form.reset({ code: '', name: '', departmentId: null, level: 1, description: '', isActive: true });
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
      exportValue: (r) => r.departmentName ?? 'All',
      render: (r) => r.departmentName ?? 'General',
    },
    {
      key: 'level',
      header: 'Level',
      sortable: true,
      exportValue: (r) => r.level,
      render: (r) => <Badge variant="outline">L{r.level}</Badge>,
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

  const rowActions: DataTableRowAction<DesignationItem>[] = hasPermission('designations.update')
    ? [
        {
          label: 'Edit Designation',
          onClick: (row) => {
            setEditing(row);
            setDialogOpen(true);
          },
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Designations"
        description="Job titles, hierarchy levels, and department mappings."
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
              Add Designation
            </Button>
          ) : null
        }
      />

      <DataTable
        data={designationsQuery.data?.data ?? []}
        columns={columns}
        isLoading={designationsQuery.isLoading}
        isError={designationsQuery.isError}
        errorMessage={designationsQuery.error?.message}
        onRetry={() => void designationsQuery.refetch()}
        onRefresh={() => void designationsQuery.refetch()}
        searchPlaceholder="Search designations..."
        exportFilename="revotek-designations"
        rowActions={rowActions}
        emptyTitle="No designations configured"
        emptyDescription="Create designations such as Senior Lift Technician, Service Supervisor, or Sales Executive."
      />

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Designation' : 'Create Designation'}</DialogTitle>
            <DialogDescription>Specify designation code, level, and optional department.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="code" label="Code" placeholder="e.g. TECH_SR" required />
              <TextInputField control={form.control} name="level" label="Hierarchy Level" type="number" required />
            </div>
            <TextInputField control={form.control} name="name" label="Designation Name" placeholder="e.g. Senior Technician" required />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department (Optional)"
              options={(departmentsQuery.data?.data ?? []).map((d) => ({ label: d.name, value: d.id }))}
            />
            <TextareaField control={form.control} name="description" label="Description" />
            <CheckboxField control={form.control} name="isActive" label="Active designation" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Designation'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
