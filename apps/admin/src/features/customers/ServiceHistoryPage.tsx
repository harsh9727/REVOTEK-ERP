import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createServiceHistorySchema,
  type CreateServiceHistoryInput,
  type ElevatorItem,
  type ElevatorServiceHistoryItem,
  type EmployeeItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextareaField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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

export function ServiceHistoryPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ElevatorServiceHistoryItem | null>(null);
  const [viewing, setViewing] = React.useState<ElevatorServiceHistoryItem | null>(null);
  const handleRecordDownload = useRecordDownload();

  const historyQuery = useQuery({
    queryKey: ['customers', 'service-history'],
    queryFn: () => apiGet<ElevatorServiceHistoryItem[]>('/customers/service-history'),
  });

  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateServiceHistoryInput>({
    resolver: zodResolver(createServiceHistorySchema),
    defaultValues: {
      elevatorId: '',
      serviceDate: new Date().toISOString().slice(0, 10),
      serviceType: 'Routine Preventive Maintenance',
      technicianEmployeeId: null,
      summary: '',
      partsReplaced: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateServiceHistoryInput) =>
      editing
        ? apiPatch(`/customers/service-history/${editing.id}`, payload)
        : apiPost('/customers/service-history', payload),
    onSuccess: () => {
      toast.success(editing ? 'Service record updated' : 'Service record logged');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'service-history'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<ElevatorServiceHistoryItem>[] = [
    { key: 'serviceDate', header: 'Date', exportValue: (r) => r.serviceDate, render: (r) => <span className="font-mono text-xs">{r.serviceDate}</span> },
    {
      key: 'elevatorCode',
      header: 'Elevator',
      exportValue: (r) => `${r.elevatorCode} - ${r.elevatorName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.elevatorCode} — {r.elevatorName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName}</p>
        </div>
      ),
    },
    { key: 'serviceType', header: 'Service Type', exportValue: (r) => r.serviceType, render: (r) => r.serviceType },
    { key: 'technicianName', header: 'Technician', exportValue: (r) => r.technicianName ?? '', render: (r) => r.technicianName || '—' },
    { key: 'summary', header: 'Summary', exportValue: (r) => r.summary, render: (r) => <span className="line-clamp-2 max-w-xs text-xs">{r.summary}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Elevator Service History"
        description="Chronological maintenance, repair, and parts replacement logs per elevator unit."
        actions={
          hasPermission('elevators.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Log Service Entry
            </Button>
          ) : null
        }
      />

      <DataTable
        data={historyQuery.data?.data ?? []}
        columns={columns}
        isLoading={historyQuery.isLoading}
        isError={historyQuery.isError}
        errorMessage={historyQuery.error?.message}
        onRetry={() => void historyQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              elevatorId: r.elevatorId,
              serviceDate: r.serviceDate,
              serviceType: r.serviceType,
              technicianEmployeeId: null,
              summary: r.summary,
              partsReplaced: r.partsReplaced ?? '',
            });
            setOpen(true);
          },
          canEdit: hasPermission('elevators.create'),
          onDownload: (r, format) =>
            handleRecordDownload('service_history', r.id, format, `${r.elevatorCode}_Service_${r.serviceDate}`),
          canDownload: hasPermission('elevators.read'),
        }}
        exportFilename="revotek-elevator-service-history"
        emptyTitle="No service history entries"
        emptyDescription="Log preventive maintenance, breakdown repairs, or modernization milestones."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit Service Log (${editing.elevatorCode})` : 'Log Elevator Service Entry'}
            </DialogTitle>
            <DialogDescription>Record work completed and components replaced.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="elevatorId"
              label="Elevator"
              required
              options={(elevatorsQuery.data?.data ?? []).map((e) => ({
                label: `${e.elevatorCode} — ${e.elevatorName} (${e.siteName})`,
                value: e.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DatePickerField control={form.control} name="serviceDate" label="Service Date" required />
              <TextInputField control={form.control} name="serviceType" label="Service Type" required />
            </div>
            <SelectField
              control={form.control}
              name="technicianEmployeeId"
              label="Technician (Optional)"
              options={(employeesQuery.data?.data ?? []).map((e) => ({
                label: `${e.employeeCode} — ${e.fullName}`,
                value: e.id,
              }))}
            />
            <TextareaField control={form.control} name="summary" label="Work Summary" required />
            <TextareaField control={form.control} name="partsReplaced" label="Parts Replaced" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Save Log</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Service Log — ${viewing.elevatorName}` : 'Service Details'}
        subtitle={viewing ? `${viewing.elevatorCode} • ${viewing.serviceDate}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Maintenance Summary',
                  fields: [
                    { label: 'Site', value: viewing.siteName },
                    { label: 'Service Type', value: viewing.serviceType },
                    { label: 'Technician', value: viewing.technicianName },
                    { label: 'Parts Replaced', value: viewing.partsReplaced },
                    { label: 'Work Summary', value: viewing.summary, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
