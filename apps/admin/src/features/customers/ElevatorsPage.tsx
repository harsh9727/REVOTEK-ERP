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
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
    mutationFn: (payload: CreateElevatorInput) => apiPost('/customers/elevators', payload),
    onSuccess: () => {
      toast.success('Elevator registered');
      setOpen(false);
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
        exportFilename="revotek-elevators"
        emptyTitle="No elevators registered"
        emptyDescription="Register elevator assets under customer sites to track AMC and service history."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Register Elevator Asset</DialogTitle>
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
    </div>
  );
}
