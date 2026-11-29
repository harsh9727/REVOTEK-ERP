import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createDepartmentSchema,
  type CreateDepartmentInput,
  type DepartmentItem,
  type EmployeeItem,
  type UpdateDepartmentInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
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

export function DepartmentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<DepartmentItem | null>(null);
  const [archiving, setArchiving] = React.useState<DepartmentItem | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees?pageSize=100'),
  });

  const form = useForm<CreateDepartmentInput>({
    resolver: zodResolver(createDepartmentSchema),
    defaultValues: { code: '', name: '', headEmployeeId: null, description: '', isActive: true },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        code: editing.code,
        name: editing.name,
        headEmployeeId: editing.headEmployeeId,
        description: editing.description ?? '',
        isActive: editing.isActive,
      });
    } else {
      form.reset({ code: '', name: '', headEmployeeId: null, description: '', isActive: true });
    }
  }, [editing, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateDepartmentInput) =>
      editing
        ? apiPatch<DepartmentItem, UpdateDepartmentInput>(`/hr/departments/${editing.id}`, payload)
        : apiPost<DepartmentItem, CreateDepartmentInput>('/hr/departments', payload),
    onSuccess: () => {
      toast.success(editing ? 'Department updated' : 'Department created');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'departments'] });
    },
    onError: (err) => toast.error('Operation failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/departments/${id}/archive`),
    onSuccess: () => {
      toast.success('Department archived');
      setArchiving(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'departments'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const columns: DataTableColumn<DepartmentItem>[] = [
    {
      key: 'code',
      header: 'Code',
      sortable: true,
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Department Name',
      sortable: true,
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'headEmployeeName',
      header: 'Department Head',
      exportValue: (r) => r.headEmployeeName ?? '',
      render: (r) => r.headEmployeeName ?? 'Unassigned',
    },
    {
      key: 'employeeCount',
      header: 'Employees',
      sortable: true,
      exportValue: (r) => r.employeeCount,
      render: (r) => <Badge variant="outline">{r.employeeCount}</Badge>,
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

  const rowActions: DataTableRowAction<DepartmentItem>[] = [
    {
      label: 'Edit',
      disabled: () => !hasPermission('departments.update'),
      onClick: (r) => {
        setEditing(r);
        setDialogOpen(true);
      },
    },
    {
      label: 'Archive',
      destructive: true,
      disabled: () => !hasPermission('departments.delete'),
      onClick: (r) => setArchiving(r),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments"
        description="Manage organizational departments, department heads, and headcount assignments."
        actions={
          hasPermission('departments.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Department
            </Button>
          ) : null
        }
      />

      <DataTable
        data={departmentsQuery.data?.data ?? []}
        columns={columns}
        isLoading={departmentsQuery.isLoading}
        isError={departmentsQuery.isError}
        errorMessage={departmentsQuery.error?.message}
        onRetry={() => void departmentsQuery.refetch()}
        onRefresh={() => void departmentsQuery.refetch()}
        rowActions={rowActions}
        exportFilename="revotek-departments"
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
            <DialogTitle>{editing ? 'Edit Department' : 'Create Department'}</DialogTitle>
            <DialogDescription>Configure department code, name, and reporting head.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <TextInputField control={form.control} name="code" label="Code" required placeholder="SVC" />
            <TextInputField control={form.control} name="name" label="Name" required placeholder="Service Operations" />
            <SelectField
              control={form.control}
              name="headEmployeeId"
              label="Department Head"
              options={[
                { value: '', label: 'None / Unassigned' },
                ...(employeesQuery.data?.data ?? []).map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} - ${e.fullName}`,
                })),
              ]}
            />
            <TextareaField control={form.control} name="description" label="Description" />
            <CheckboxField control={form.control} name="isActive" label="Department is active" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        title="Archive Department?"
        description={`Archive '${archiving?.name}'? Departments with assigned employees or designations cannot be archived.`}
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
