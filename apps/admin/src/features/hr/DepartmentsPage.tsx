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
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
  const [viewing, setViewing] = React.useState<DepartmentItem | null>(null);
  const [archiving, setArchiving] = React.useState<DepartmentItem | null>(null);
  const handleRecordDownload = useRecordDownload();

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
    defaultValues: { name: '', headEmployeeId: null, isActive: true },
  });

  React.useEffect(() => {
    if (editing) {
      form.reset({
        name: editing.name,
        headEmployeeId: editing.headEmployeeId,
        isActive: editing.isActive,
      });
    } else {
      form.reset({ name: '', headEmployeeId: null, isActive: true });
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
        searchPlaceholder="Search department name or code..."
        filterConfig={[
          {
            key: 'isActive',
            label: 'Status',
            type: 'boolean',
            allLabel: 'All Departments',
          },
        ]}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            setDialogOpen(true);
          },
          canEdit: hasPermission('departments.update'),
          onDelete: (r) => setArchiving(r),
          canDelete: hasPermission('departments.delete'),
          onDownload: (r, format) =>
            handleRecordDownload('department', r.id, format, `${r.code}_Department_Report`),
          canDownload: hasPermission('departments.read'),
        }}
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
            <DialogDescription>Configure department name and reporting head.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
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

        <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing?.name ?? 'Department Details'}
        subtitle={viewing ? `Code: ${viewing.code}` : undefined}
        badge={
          viewing ? (
            <Badge variant={viewing.isActive ? 'success' : 'secondary'}>
              {viewing.isActive ? 'ACTIVE' : 'INACTIVE'}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
              {
                title: 'Department Information',
                fields: [
                  { label: 'Code', value: viewing.code },
                  { label: 'Department Name', value: viewing.name },
                  { label: 'Department Head', value: viewing.headEmployeeName },
                  { label: 'Employee Headcount', value: String(viewing.employeeCount) },
                  { label: 'Description', value: viewing.description, span: 2 },
                ],
              },
            ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(archiving)}
        onOpenChange={(o) => !o && setArchiving(null)}
        entityName="department"
        recordLabel={archiving?.name}
        description={`Are you sure you want to delete/archive department '${archiving?.name ?? ''}'? Departments with assigned employees or designations cannot be archived.`}
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiving && !archiveMutation.isPending) archiveMutation.mutate(archiving.id);
        }}
      />
    </div>
  );
}
