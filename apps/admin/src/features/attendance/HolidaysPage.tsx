import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createHolidaySchema,
  HOLIDAY_TYPES,
  type CreateHolidayInput,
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

  const form = useForm<CreateHolidayInput>({
    resolver: zodResolver(createHolidaySchema),
    defaultValues: {
      name: '',
      holidayDate: new Date().toISOString().slice(0, 10),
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
    {
      key: 'holidayDate',
      header: 'Date',
      sortable: true,
      exportValue: (r) => r.holidayDate,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.holidayDate}</span>,
    },
    {
      key: 'name',
      header: 'Holiday Name',
      sortable: true,
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'holidayType',
      header: 'Category',
      exportValue: (r) => r.holidayType,
      render: (r) => <Badge variant="outline">{r.holidayType.toUpperCase()}</Badge>,
    },
    {
      key: 'isOptional',
      header: 'Type',
      exportValue: (r) => (r.isOptional ? 'Optional' : 'Mandatory'),
      render: (r) => (
        <Badge variant={r.isOptional ? 'secondary' : 'success'}>
          {r.isOptional ? 'Optional' : 'Mandatory'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Holiday Calendar"
        description="Manage national, regional, and company-declared holidays."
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
        searchPlaceholder="Search holidays..."
        exportFilename="revotek-holidays"
        emptyTitle="No holidays added yet"
        emptyDescription="Add public and company holidays for payroll and leave calculations."
      />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Holiday</DialogTitle>
            <DialogDescription>Schedule a new holiday on the company calendar.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <TextInputField control={form.control} name="name" label="Holiday Name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="holidayDate" label="Date" required />
              <SelectField
                control={form.control}
                name="holidayType"
                label="Category"
                required
                options={HOLIDAY_TYPES.map((t) => ({ label: t.toUpperCase(), value: t }))}
              />
            </div>
            <CheckboxField control={form.control} name="isOptional" label="Optional holiday" />
            <TextareaField control={form.control} name="description" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : 'Save Holiday'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
