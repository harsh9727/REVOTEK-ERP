import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createHolidaySchema,
  HOLIDAY_TYPES,
  type CreateHolidayInput,
  type DepartmentItem,
  type HolidayItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import {
  CheckboxField,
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function HolidaysPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const holidaysQuery = useQuery({
    queryKey: ['attendance', 'holidays'],
    queryFn: () => apiGet<HolidayItem[]>('/attendance/holidays'),
  });

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const form = useForm<CreateHolidayInput>({
    resolver: zodResolver(createHolidaySchema),
    defaultValues: {
      name: '',
      holidayDate: new Date().toISOString().slice(0, 10),
      departmentId: null,
      holidayType: 'national',
      isOptional: false,
      description: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateHolidayInput) =>
      apiPost<HolidayItem, CreateHolidayInput>('/attendance/holidays', payload),
    onSuccess: () => {
      toast.success('Holiday added');
      setDialogOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'holidays'] });
    },
    onError: (err) => toast.error('Failed to add holiday', err.message),
  });

  const columns: DataTableColumn<HolidayItem>[] = [
    { key: 'holidayDate', header: 'Date', sortable: true, exportValue: (r) => r.holidayDate, render: (r) => <span className="font-mono text-xs font-semibold">{r.holidayDate}</span> },
    { key: 'name', header: 'Holiday Name', sortable: true, exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'departmentName', header: 'Scope', exportValue: (r) => r.departmentName ?? 'Company-wide', render: (r) => r.departmentName ?? 'Company-wide' },
    { key: 'holidayType', header: 'Category', exportValue: (r) => r.holidayType, render: (r) => <Badge variant="outline">{r.holidayType.toUpperCase()}</Badge> },
    { key: 'isOptional', header: 'Type', exportValue: (r) => (r.isOptional ? 'Optional' : 'Mandatory'), render: (r) => <Badge variant={r.isOptional ? 'secondary' : 'success'}>{r.isOptional ? 'Optional' : 'Mandatory'}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company & Department Holidays"
        description="Configure public and department-specific holidays recognized by Attendance and Payroll proration."
        actions={
          hasPermission('holidays.create') ? (
            <Button type="button" onClick={() => setDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Holiday
            </Button>
          ) : null
        }
      />

      <DataTable
        data={holidaysQuery.data?.data ?? []}
        columns={columns}
        isLoading={holidaysQuery.isLoading}
        isError={holidaysQuery.isError}
        errorMessage={holidaysQuery.error?.message}
        onRetry={() => void holidaysQuery.refetch()}
        onRefresh={() => void holidaysQuery.refetch()}
        exportFilename="revotek-holidays"
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Holiday</DialogTitle>
            <DialogDescription>Register a company-wide or department holiday.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <TextInputField control={form.control} name="name" label="Holiday Name" required placeholder="Republic Day" />
            <DatePickerField control={form.control} name="holidayDate" label="Holiday Date" required />
            <SelectField
              control={form.control}
              name="departmentId"
              label="Department Scope"
              options={[
                { value: '', label: 'All Departments (Company-wide)' },
                ...(departmentsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ]}
            />
            <SelectField
              control={form.control}
              name="holidayType"
              label="Category"
              options={HOLIDAY_TYPES.map((t) => ({ value: t, label: t.toUpperCase() }))}
            />
            <CheckboxField control={form.control} name="isOptional" label="Optional / Restricted holiday" />
            <TextareaField control={form.control} name="description" label="Description" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Holiday</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
