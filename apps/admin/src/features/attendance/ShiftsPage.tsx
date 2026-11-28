import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createShiftSchema,
  type CreateShiftInput,
  type ShiftItem,
  type UpdateShiftInput,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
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

export function ShiftsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ShiftItem | null>(null);

  const shiftsQuery = useQuery({
    queryKey: ['attendance', 'shifts'],
    queryFn: () => apiGet<ShiftItem[]>('/attendance/shifts'),
  });

  const form = useForm<CreateShiftInput>({
    resolver: zodResolver(createShiftSchema),
    defaultValues: {
      code: '',
      name: '',
      startTime: '09:00',
      endTime: '18:00',
      graceMinutes: 15,
      isActive: true,
    },
  });

  React.useEffect(() => {
    if (!dialogOpen) return;
    if (editing) {
      form.reset({
        code: editing.code,
        name: editing.name,
        startTime: editing.startTime,
        endTime: editing.endTime,
        graceMinutes: editing.graceMinutes,
        isActive: editing.isActive,
      });
    } else {
      form.reset({
        code: '',
        name: '',
        startTime: '09:00',
        endTime: '18:00',
        graceMinutes: 15,
        isActive: true,
      });
    }
  }, [dialogOpen, editing, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: CreateShiftInput) =>
      editing
        ? apiPatch<ShiftItem, UpdateShiftInput>(`/attendance/shifts/${editing.id}`, payload)
        : apiPost<ShiftItem, CreateShiftInput>('/attendance/shifts', payload),
    onSuccess: () => {
      toast.success(editing ? 'Shift updated' : 'Shift created');
      setDialogOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'shifts'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<ShiftItem>[] = [
    {
      key: 'code',
      header: 'Code',
      sortable: true,
      exportValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span>,
    },
    {
      key: 'name',
      header: 'Shift Name',
      sortable: true,
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'timing',
      header: 'Timings',
      exportValue: (r) => `${r.startTime} - ${r.endTime}`,
      render: (r) => `${r.startTime} — ${r.endTime}`,
    },
    {
      key: 'graceMinutes',
      header: 'Grace Period',
      exportValue: (r) => `${r.graceMinutes} min`,
      render: (r) => `${r.graceMinutes} mins`,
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

  const rowActions: DataTableRowAction<ShiftItem>[] = hasPermission('shifts.create')
    ? [
        {
          label: 'Edit Shift',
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
        title="Work Shifts"
        description="Configure standard office and field service shift schedules."
        actions={
          hasPermission('shifts.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Shift
            </Button>
          ) : null
        }
      />

      <DataTable
        data={shiftsQuery.data?.data ?? []}
        columns={columns}
        isLoading={shiftsQuery.isLoading}
        isError={shiftsQuery.isError}
        errorMessage={shiftsQuery.error?.message}
        onRetry={() => void shiftsQuery.refetch()}
        onRefresh={() => void shiftsQuery.refetch()}
        searchPlaceholder="Search shifts..."
        exportFilename="revotek-shifts"
        rowActions={rowActions}
        emptyTitle="No shifts configured"
        emptyDescription="Create shifts such as General Shift (09:00–18:00) or Emergency Field Shift."
      />

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit Shift' : 'Create Work Shift'}</DialogTitle>
            <DialogDescription>Specify shift timings in 24-hour HH:MM format.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => saveMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="code" label="Code" placeholder="GEN" required />
              <TextInputField control={form.control} name="name" label="Shift Name" placeholder="General Shift" required />
              <TextInputField control={form.control} name="startTime" label="Start Time (HH:MM)" required />
              <TextInputField control={form.control} name="endTime" label="End Time (HH:MM)" required />
              <TextInputField control={form.control} name="graceMinutes" label="Grace Minutes" type="number" required />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active shift" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Shift'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
