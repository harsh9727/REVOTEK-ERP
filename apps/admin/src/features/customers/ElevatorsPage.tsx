import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createElevatorSchema,
  ELEVATOR_DRIVE_TYPES,
  ELEVATOR_STATUSES,
  ELEVATOR_TYPES,
  type CreateElevatorInput,
  type ElevatorItem,
  type ElevatorStatus,
  type SiteItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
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

const STATUS_BADGE: Record<ElevatorStatus, 'success' | 'warning' | 'destructive' | 'secondary'> = {
  operational: 'success',
  under_maintenance: 'warning',
  breakdown: 'destructive',
  modernizing: 'warning',
  decommissioned: 'secondary',
};

export function ElevatorsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ElevatorItem | null>(null);
  const [viewing, setViewing] = React.useState<ElevatorItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<ElevatorItem>({
    buildUrl: (r) => `/customers/elevators/${r.id}`,
    invalidateKeys: [['customers', 'elevators']],
    successTitle: 'Elevator deleted',
  });

  const elevatorsQuery = useQuery({
    queryKey: ['customers', 'elevators'],
    queryFn: () => apiGet<ElevatorItem[]>('/customers/elevators'),
  });

  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });

  const form = useForm<CreateElevatorInput>({
    resolver: zodResolver(createElevatorSchema),
    defaultValues: {
      siteId: '',
      elevatorName: '',
      serialNumber: '',
      makeModel: 'Revotek Gearless MRL',
      elevatorType: 'passenger',
      driveType: 'mrl',
      capacityKg: 680,
      stopsCount: 6,
      installationDate: '',
      warrantyExpiryDate: '',
      status: 'operational',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateElevatorInput) =>
      editing
        ? apiPatch(`/customers/elevators/${editing.id}`, payload)
        : apiPost('/customers/elevators', payload),
    onSuccess: () => {
      toast.success(editing ? 'Elevator updated' : 'Elevator registered');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['customers', 'elevators'] });
    },
    onError: (err) => toast.error('Registration failed', err.message),
  });

  const columns: DataTableColumn<ElevatorItem>[] = [
    { key: 'elevatorCode', header: 'Lift Code', exportValue: (r) => r.elevatorCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.elevatorCode}</span> },
    {
      key: 'elevatorName',
      header: 'Elevator & Site',
      exportValue: (r) => `${r.elevatorName} (${r.siteName})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.elevatorName}</p>
          <p className="text-xs text-muted-foreground">{r.siteName} &bull; {r.customerName}</p>
        </div>
      ),
    },
    {
      key: 'specs',
      header: 'Specifications',
      exportValue: (r) => `${r.elevatorType} / ${r.driveType} / ${r.capacityKg}kg / ${r.stopsCount} stops`,
      render: (r) => `${r.elevatorType} • ${r.driveType.toUpperCase()} • ${r.capacityKg} kg • ${r.stopsCount} stops`,
    },
    { key: 'makeModel', header: 'Make / Model', exportValue: (r) => r.makeModel, render: (r) => r.makeModel },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Elevators Register"
        description="Complete asset register of installed and serviced elevator units."
        actions={
          hasPermission('elevators.create') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Register Elevator
            </Button>
          ) : null
        }
      />

      <DataTable
        data={elevatorsQuery.data?.data ?? []}
        columns={columns}
        isLoading={elevatorsQuery.isLoading}
        isError={elevatorsQuery.isError}
        errorMessage={elevatorsQuery.error?.message}
        onRetry={() => void elevatorsQuery.refetch()}
        onRefresh={() => void elevatorsQuery.refetch()}
        searchPlaceholder="Search elevator code, name, model, or site..."
        filterConfig={[
          {
            key: 'elevatorType',
            label: 'Elevator Type',
            type: 'select',
            allLabel: 'All Types',
            options: ELEVATOR_TYPES.map((t) => ({ value: t, label: t.toUpperCase() })),
          },
          {
            key: 'driveType',
            label: 'Drive Type',
            type: 'select',
            allLabel: 'All Drives',
            options: ELEVATOR_DRIVE_TYPES.map((d) => ({ value: d, label: d.toUpperCase() })),
          },
        ]}
        statusOptions={ELEVATOR_STATUSES.map((s) => ({
          value: s,
          label: s.replace(/_/g, ' ').toUpperCase(),
        }))}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              siteId: r.siteId,
              elevatorName: r.elevatorName,
              serialNumber: r.serialNumber ?? '',
              makeModel: r.makeModel,
              elevatorType: r.elevatorType,
              driveType: r.driveType,
              capacityKg: r.capacityKg,
              stopsCount: r.stopsCount,
              installationDate: r.installationDate ?? '',
              warrantyExpiryDate: r.warrantyExpiryDate ?? '',
              status: r.status,
            });
            setOpen(true);
          },
          canEdit: hasPermission('elevators.create'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('elevators.create'),
          onDownload: (r, format) =>
            handleRecordDownload('elevator', r.id, format, `${r.elevatorCode}_Elevator_Report`),
          canDownload: hasPermission('elevators.read'),
        }}
        exportFilename="revotek-elevators"
        emptyTitle="No elevators registered"
        emptyDescription="Register elevator assets under customer sites to track AMC and service history."
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${editing.elevatorCode}` : 'Register Elevator Asset'}
            </DialogTitle>
            <DialogDescription>Elevator code (ELV-XXXX) is generated automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <SelectField
              control={form.control}
              name="siteId"
              label="Site / Building"
              required
              options={(sitesQuery.data?.data ?? []).map((s) => ({
                label: `${s.siteCode} — ${s.siteName} (${s.customerName})`,
                value: s.id,
              }))}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="elevatorName" label="Unit Label (e.g. Wing A Lift 1)" required />
              <TextInputField control={form.control} name="makeModel" label="Make & Model" required />
              <TextInputField control={form.control} name="serialNumber" label="Serial Number" />
              <SelectField
                control={form.control}
                name="status"
                label="Operational Status"
                required
                options={ELEVATOR_STATUSES.map((s) => ({ label: s.replace(/_/g, ' '), value: s }))}
              />
              <SelectField
                control={form.control}
                name="elevatorType"
                label="Elevator Type"
                required
                options={ELEVATOR_TYPES.map((t) => ({ label: t, value: t }))}
              />
              <SelectField
                control={form.control}
                name="driveType"
                label="Drive System"
                required
                options={ELEVATOR_DRIVE_TYPES.map((d) => ({ label: d.toUpperCase(), value: d }))}
              />
              <TextInputField control={form.control} name="capacityKg" label="Capacity (kg)" type="number" required />
              <TextInputField control={form.control} name="stopsCount" label="No. of Stops" type="number" required />
              <DatePickerField control={form.control} name="installationDate" label="Installation Date" />
              <DatePickerField control={form.control} name="warrantyExpiryDate" label="Warranty Expiry" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Register Elevator</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.elevatorCode} — ${viewing.elevatorName}` : 'Elevator Asset'}
        subtitle={viewing ? `${viewing.siteName} • ${viewing.customerName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE[viewing.status]}>
              {viewing.status.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Specifications',
                  fields: [
                    { label: 'Make & Model', value: viewing.makeModel },
                    { label: 'Serial Number', value: viewing.serialNumber },
                    { label: 'Type / Drive', value: `${viewing.elevatorType} / ${viewing.driveType}` },
                    { label: 'Capacity / Stops', value: `${viewing.capacityKg} kg / ${viewing.stopsCount} stops` },
                    { label: 'Installation Date', value: viewing.installationDate },
                    { label: 'Warranty Expiry', value: viewing.warrantyExpiryDate },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="elevator"
        recordLabel={deleteState.target?.elevatorName}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
