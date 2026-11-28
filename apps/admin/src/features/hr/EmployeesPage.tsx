import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  createEmployeeSchema,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  type CreateEmployeeInput,
  type DepartmentItem,
  type DesignationItem,
  type EmployeeItem,
  type EmployeeStatus,
  type UpdateEmployeeInput,
} from '@revotek/shared';
import { Plus, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
} from '@/components/shared/DataTable';
import {
  DatePickerField,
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

const STATUS_BADGE: Record<EmployeeStatus, 'success' | 'warning' | 'secondary' | 'destructive'> = {
  active: 'success',
  probation: 'warning',
  on_leave: 'warning',
  resigned: 'secondary',
  terminated: 'destructive',
  archived: 'secondary',
};

export function EmployeesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<EmployeeItem | null>(null);
  const [viewing, setViewing] = React.useState<EmployeeItem | null>(null);
  const [archiving, setArchiving] = React.useState<EmployeeItem | null>(null);

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', queryState],
    queryFn: () =>
      apiGet<EmployeeItem[]>('/hr/employees', {
        page: queryState.page,
        pageSize: queryState.pageSize,
        search: queryState.search || undefined,
        status: queryState.status,
        sortBy: queryState.sortBy,
        sortOrder: queryState.sortOrder,
      }),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const designationsQuery = useQuery({
    queryKey: ['hr', 'designations'],
    queryFn: () => apiGet<DesignationItem[]>('/hr/designations'),
  });

  const departments = React.useMemo(
    () => departmentsQuery.data?.data ?? [],
    [departmentsQuery.data],
  );
  const designations = React.useMemo(
    () => designationsQuery.data?.data ?? [],
    [designationsQuery.data],
  );

  const form = useForm<CreateEmployeeInput>({
    resolver: zodResolver(createEmployeeSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      alternatePhone: '',
      departmentId: '',
      designationId: '',
      employmentType: 'full_time',
      status: 'active',
      joiningDate: new Date().toISOString().slice(0, 10),
      city: '',
      state: '',
      address: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      notes: '',
    },
  });

  React.useEffect(() => {
    if (!formOpen) return;
    if (editing) {
      form.reset({
        fullName: editing.fullName,
        email: editing.email,
        phone: editing.phone,
        alternatePhone: editing.alternatePhone ?? '',
        departmentId: editing.departmentId,
        designationId: editing.designationId,
        employmentType: editing.employmentType,
        status: editing.status,
        joiningDate: editing.joiningDate,
        city: editing.city ?? '',
        state: editing.state ?? '',
        address: editing.address ?? '',
        emergencyContactName: editing.emergencyContactName ?? '',
        emergencyContactPhone: editing.emergencyContactPhone ?? '',
        notes: editing.notes ?? '',
      });
    } else {
      form.reset({
        fullName: '',
        email: '',
        phone: '',
        alternatePhone: '',
        departmentId: departments[0]?.id ?? '',
        designationId: designations[0]?.id ?? '',
        employmentType: 'full_time',
        status: 'active',
        joiningDate: new Date().toISOString().slice(0, 10),
        city: '',
        state: '',
        address: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        notes: '',
      });
    }
  }, [formOpen, editing, form, departments, designations]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateEmployeeInput) =>
      editing
        ? apiPatch<EmployeeItem, UpdateEmployeeInput>(`/hr/employees/${editing.id}`, payload)
        : apiPost<EmployeeItem, CreateEmployeeInput>('/hr/employees', payload),
    onSuccess: () => {
      toast.success(editing ? 'Employee updated' : 'Employee created');
      setFormOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
      void queryClient.invalidateQueries({ queryKey: ['hr', 'departments'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/hr/employees/${id}/archive`),
    onSuccess: () => {
      toast.success('Employee archived');
      setArchiving(null);
      void queryClient.invalidateQueries({ queryKey: ['hr', 'employees'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const columns: DataTableColumn<EmployeeItem>[] = [
    {
      key: 'employeeCode',
      header: 'Emp Code',
      sortable: true,
      exportValue: (r) => r.employeeCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.employeeCode}</span>,
    },
    {
      key: 'fullName',
      header: 'Employee',
      sortable: true,
      exportValue: (r) => r.fullName,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.fullName}</p>
          <p className="text-xs text-muted-foreground">{r.email}</p>
        </div>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department',
      exportValue: (r) => r.departmentName,
      render: (r) => r.departmentName,
    },
    {
      key: 'designationName',
      header: 'Designation',
      exportValue: (r) => r.designationName,
      render: (r) => r.designationName,
    },
    {
      key: 'phone',
      header: 'Phone',
      exportValue: (r) => r.phone,
      render: (r) => r.phone,
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>
          {r.status.replace(/_/g, ' ').toUpperCase()}
        </Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<EmployeeItem>[] = [
    { label: 'View Profile', onClick: (row) => setViewing(row) },
    ...(hasPermission('employees.update')
      ? [
          {
            label: 'Edit Employee',
            onClick: (row: EmployeeItem) => {
              setEditing(row);
              setFormOpen(true);
            },
          },
        ]
      : []),
    ...(hasPermission('employees.delete')
      ? [
          {
            label: 'Archive Employee',
            destructive: true,
            onClick: (row: EmployeeItem) => setArchiving(row),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employees"
        description="Central employee directory, profiles, department assignments, and status management."
        actions={
          hasPermission('employees.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Employee
            </Button>
          ) : null
        }
      />

      <DataTable
        data={employeesQuery.data?.data ?? []}
        columns={columns}
        isLoading={employeesQuery.isLoading}
        isError={employeesQuery.isError}
        errorMessage={employeesQuery.error?.message}
        onRetry={() => void employeesQuery.refetch()}
        onRefresh={() => void employeesQuery.refetch()}
        searchPlaceholder="Search code, name, email, or phone..."
        statusOptions={EMPLOYEE_STATUSES.map((s) => ({
          label: s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          value: s,
        }))}
        exportFilename="revotek-employees"
        canExport={hasPermission('employees.export')}
        rowActions={rowActions}
        totalItems={employeesQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No employees found"
        emptyDescription="Add your first employee record after configuring departments and designations."
        emptyAction={
          hasPermission('employees.create') ? (
            <Button type="button" size="sm" onClick={() => setFormOpen(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Add Employee
            </Button>
          ) : null
        }
      />

      {/* Create / Edit Employee Dialog */}
      <Dialog open={formOpen} onOpenChange={(open) => { setFormOpen(open); if (!open) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.fullName}` : 'Add New Employee'}</DialogTitle>
            <DialogDescription>
              {editing ? `Employee Code: ${editing.employeeCode}` : 'Employee code is auto-generated on save.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="fullName" label="Full Name" required />
              <TextInputField control={form.control} name="email" label="Work Email" type="email" required />
              <TextInputField control={form.control} name="phone" label="Primary Phone" required />
              <TextInputField control={form.control} name="alternatePhone" label="Alternate Phone" />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department"
                required
                options={departments.map((d) => ({ label: d.name, value: d.id }))}
              />
              <SelectField
                control={form.control}
                name="designationId"
                label="Designation"
                required
                options={designations.map((d) => ({ label: d.name, value: d.id }))}
              />
              <SelectField
                control={form.control}
                name="employmentType"
                label="Employment Type"
                required
                options={EMPLOYMENT_TYPES.map((t) => ({ label: t.replace(/_/g, ' '), value: t }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Status"
                required
                options={EMPLOYEE_STATUSES.map((s) => ({ label: s.replace(/_/g, ' '), value: s }))}
              />
              <DatePickerField control={form.control} name="joiningDate" label="Joining Date" required />
              <TextInputField control={form.control} name="city" label="City" />
              <TextInputField control={form.control} name="emergencyContactName" label="Emergency Contact Name" />
              <TextInputField control={form.control} name="emergencyContactPhone" label="Emergency Contact Phone" />
              <TextareaField control={form.control} name="address" label="Address" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Employee'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Profile View Dialog */}
      <Dialog open={Boolean(viewing)} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{viewing?.fullName}</DialogTitle>
            <DialogDescription>
              {viewing?.employeeCode} &bull; {viewing?.designationName} ({viewing?.departmentName})
            </DialogDescription>
          </DialogHeader>
          {viewing ? (
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Email</p>
                <p className="font-medium">{viewing.email}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Phone</p>
                <p className="font-medium">{viewing.phone}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Joining Date</p>
                <p className="font-medium">{viewing.joiningDate}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <Badge variant={STATUS_BADGE[viewing.status]}>{viewing.status}</Badge>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">Emergency Contact</p>
                <p className="font-medium">
                  {viewing.emergencyContactName || 'Not set'}{' '}
                  {viewing.emergencyContactPhone ? `(${viewing.emergencyContactPhone})` : ''}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">Address</p>
                <p className="font-medium">{viewing.address || '—'}</p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onOpenChange={(open) => !open && setArchiving(null)}
        title="Archive Employee"
        description={`Archive ${archiving?.fullName} (${archiving?.employeeCode})?`}
        confirmLabel="Archive"
        variant="destructive"
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archiving) {
            archiveMutation.mutate(archiving.id);
          }
        }}
      />
    </div>
  );
}
