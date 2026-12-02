import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createEnquirySchema,
  CRM_CUSTOMER_TYPES,
  CRM_PRIORITIES,
  ENQUIRY_CATEGORIES,
  ENQUIRY_STAGES,
  type CreateEnquiryInput,
  type CrmEnquiryItem,
  type CustomerItem,
  type EmployeeItem,
  type LeadItem,
} from '@revotek/shared';
import { ClipboardList, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import {
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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
import { ENQUIRY_STAGE_BADGE, formatLabel, INR_FORMATTER, PRIORITY_BADGE } from './CrmBadges';

export function CrmEnquiriesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CrmEnquiryItem | null>(null);
  const [viewing, setViewing] = React.useState<CrmEnquiryItem | null>(null);
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    stage: 'all',
    enquiryType: 'all',
  });

  const enquiriesQuery = useQuery({
    queryKey: ['crm', 'enquiries', filterValues],
    queryFn: ({ signal }) =>
      apiGet<CrmEnquiryItem[]>(
        '/crm/enquiries',
        {
          stage:
            typeof filterValues.stage === 'string' && filterValues.stage !== 'all'
              ? filterValues.stage
              : undefined,
          enquiryType:
            typeof filterValues.enquiryType === 'string' && filterValues.enquiryType !== 'all'
              ? filterValues.enquiryType
              : undefined,
        },
        { signal },
      ),
  });

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'enq-lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'enq-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'enq-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateEnquiryInput>({
    resolver: zodResolver(createEnquirySchema) as unknown as Resolver<CreateEnquiryInput>,
    defaultValues: {
      enquiryDate: new Date().toISOString().slice(0, 10),
      contactPerson: '',
      contactPhone: '',
      enquiryType: 'new_installation',
      buildingType: 'commercial_building',
      floorsCount: 5,
      elevatorsCount: 1,
      elevatorCapacityKg: 680,
      elevatorSpeedMps: '1.0',
      siteLocation: '',
      budget: 0,
      expectedRequirementDate: '',
      description: '',
      priority: 'normal',
      stage: 'new',
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateEnquiryInput) =>
      editing ? apiPatch(`/crm/enquiries/${editing.id}`, payload) : apiPost('/crm/enquiries', payload),
    onSuccess: () => {
      toast.success(editing ? 'Enquiry updated' : 'Enquiry captured');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'enquiries'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createOpportunityFromEnquiry = useMutation({
    mutationFn: (enq: CrmEnquiryItem) =>
      apiPost('/crm/opportunities', {
        opportunityName: `${enq.enquiryNumber} — ${enq.contactPerson} (${formatLabel(enq.enquiryType)})`,
        enquiryId: enq.id,
        leadId: enq.leadId,
        customerId: enq.customerId,
        serviceCategory: enq.enquiryType,
        estimatedValue: Number(enq.budget || 0),
        expectedClosingDate: enq.expectedRequirementDate ?? '',
        assignedEmployeeId: enq.assignedEmployeeId,
        stage: 'qualified',
      }),
    onSuccess: () => {
      toast.success('Pipeline opportunity created from enquiry');
      void queryClient.invalidateQueries({ queryKey: ['crm', 'opportunities'] });
    },
    onError: (err) => toast.error('Conversion failed', err.message),
  });

  const columns: DataTableColumn<CrmEnquiryItem>[] = [
    {
      key: 'enquiryNumber',
      header: 'Enquiry #',
      exportValue: (r) => r.enquiryNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.enquiryNumber}</span>,
    },
    {
      key: 'contactPerson',
      header: 'Client & Requirement',
      exportValue: (r) => `${r.contactPerson} (${r.enquiryType})`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.contactPerson}</p>
          <p className="text-xs text-muted-foreground">
            {formatLabel(r.enquiryType)} • {r.floorsCount}F / {r.elevatorsCount} lifts
          </p>
        </div>
      ),
    },
    {
      key: 'budget',
      header: 'Budget',
      exportValue: (r) => r.budget,
      render: (r) => INR_FORMATTER.format(Number(r.budget || 0)),
    },
    {
      key: 'priority',
      header: 'Priority',
      exportValue: (r) => r.priority,
      render: (r) => <Badge variant={PRIORITY_BADGE[r.priority]}>{r.priority.toUpperCase()}</Badge>,
    },
    {
      key: 'stage',
      header: 'Stage',
      exportValue: (r) => r.stage,
      render: (r) => (
        <Badge variant={ENQUIRY_STAGE_BADGE[r.stage]}>{formatLabel(r.stage)}</Badge>
      ),
    },
    {
      key: 'assignedEmployeeName',
      header: 'Owner',
      exportValue: (r) => r.assignedEmployeeName ?? 'Unassigned',
      render: (r) => r.assignedEmployeeName ?? 'Unassigned',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Enquiries Management"
        description="Track detailed elevator specifications, floors, capacity, speed, budget, and qualification."
        actions={
          hasPermission('leads.create') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset();
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Enquiry
            </Button>
          ) : null
        }
      />

      <DataTable
        data={enquiriesQuery.data?.data ?? []}
        columns={columns}
        isLoading={enquiriesQuery.isLoading}
        isFetching={enquiriesQuery.isFetching}
        onRefresh={() => void enquiriesQuery.refetch()}
        searchPlaceholder="Search enquiry #, contact, site..."
        filterConfig={
          [
            {
              key: 'stage',
              label: 'Stage',
              type: 'select',
              allLabel: 'All Stages',
              options: ENQUIRY_STAGES.map((s) => ({ label: formatLabel(s), value: s })),
            },
            {
              key: 'enquiryType',
              label: 'Category',
              type: 'select',
              allLabel: 'All Categories',
              options: ENQUIRY_CATEGORIES.map((c) => ({ label: formatLabel(c), value: c })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename="revotek-crm-enquiries"
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              enquiryDate: r.enquiryDate,
              leadId: r.leadId ?? '',
              customerId: r.customerId ?? '',
              contactPerson: r.contactPerson,
              contactPhone: r.contactPhone ?? '',
              enquiryType: r.enquiryType,
              buildingType: r.buildingType,
              floorsCount: r.floorsCount,
              elevatorsCount: r.elevatorsCount,
              elevatorCapacityKg: r.elevatorCapacityKg ?? 680,
              elevatorSpeedMps: r.elevatorSpeedMps ?? '1.0',
              siteLocation: r.siteLocation ?? '',
              budget: Number(r.budget || 0),
              expectedRequirementDate: r.expectedRequirementDate ?? '',
              description: r.description ?? '',
              assignedEmployeeId: r.assignedEmployeeId ?? '',
              priority: r.priority,
              stage: r.stage,
            });
            setOpen(true);
          },
          canEdit: hasPermission('leads.update'),
          extraActions: hasPermission('leads.create')
            ? [
                {
                  label: 'Move to Pipeline',
                  onClick: (r) => createOpportunityFromEnquiry.mutate(r),
                  disabled: (r) => r.stage === 'converted' || r.stage === 'lost',
                },
              ]
            : [],
        }}
        emptyTitle="No enquiries logged"
        emptyDescription="Capture elevator specs and customer budgets directly into enquiries."
        emptyAction={
          hasPermission('leads.create') ? (
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
              <ClipboardList className="h-4 w-4" />
              New Enquiry
            </Button>
          ) : null
        }
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.enquiryNumber}` : 'Capture Technical Enquiry'}</DialogTitle>
            <DialogDescription>Specify elevator requirements, building parameters, and timeline.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <DatePickerField control={form.control} name="enquiryDate" label="Enquiry Date" />
              <TextInputField control={form.control} name="contactPerson" label="Contact Person" required />
              <TextInputField control={form.control} name="contactPhone" label="Phone" />
              <SelectField
                control={form.control}
                name="enquiryType"
                label="Enquiry Category"
                required
                options={ENQUIRY_CATEGORIES.map((c) => ({ label: formatLabel(c), value: c }))}
              />
              <SelectField
                control={form.control}
                name="buildingType"
                label="Building Type"
                options={CRM_CUSTOMER_TYPES.map((b) => ({ label: formatLabel(b), value: b }))}
              />
              <TextInputField control={form.control} name="siteLocation" label="Site Location" />
              <TextInputField control={form.control} name="floorsCount" label="Floors" type="number" />
              <TextInputField control={form.control} name="elevatorsCount" label="No. of Elevators" type="number" />
              <TextInputField control={form.control} name="elevatorCapacityKg" label="Capacity (kg)" type="number" />
              <TextInputField control={form.control} name="elevatorSpeedMps" label="Speed (m/s)" />
              <TextInputField control={form.control} name="budget" label="Estimated Budget (INR)" type="number" />
              <DatePickerField control={form.control} name="expectedRequirementDate" label="Target Date" />
              <SelectField
                control={form.control}
                name="leadId"
                label="Linked Lead"
                options={(leadsQuery.data?.data ?? []).map((l) => ({
                  label: `${l.leadNumber} — ${l.contactName}`,
                  value: l.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="customerId"
                label="Linked Customer"
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="assignedEmployeeId"
                label="Sales Owner"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  label: `${e.employeeCode} — ${e.fullName}`,
                  value: e.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="priority"
                label="Priority"
                options={CRM_PRIORITIES.map((p) => ({ label: formatLabel(p), value: p }))}
              />
              <SelectField
                control={form.control}
                name="stage"
                label="Stage"
                options={ENQUIRY_STAGES.map((s) => ({ label: formatLabel(s), value: s }))}
              />
              <div className="sm:col-span-3">
                <TextareaField control={form.control} name="description" label="Technical Requirements / Notes" />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Enquiry'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.enquiryNumber} — ${viewing.contactPerson}` : 'Enquiry Details'}
        badge={
          viewing ? <Badge variant={ENQUIRY_STAGE_BADGE[viewing.stage]}>{formatLabel(viewing.stage)}</Badge> : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Elevator & Building Specifications',
                  fields: [
                    { label: 'Category', value: formatLabel(viewing.enquiryType) },
                    { label: 'Building Type', value: formatLabel(viewing.buildingType) },
                    { label: 'Floors / Elevators', value: `${viewing.floorsCount} floors / ${viewing.elevatorsCount} lifts` },
                    { label: 'Capacity / Speed', value: `${viewing.elevatorCapacityKg ?? '—'} kg @ ${viewing.elevatorSpeedMps ?? '—'} m/s` },
                    { label: 'Location', value: viewing.siteLocation },
                    { label: 'Budget', value: INR_FORMATTER.format(Number(viewing.budget || 0)) },
                    { label: 'Expected Requirement Date', value: viewing.expectedRequirementDate },
                    { label: 'Sales Owner', value: viewing.assignedEmployeeName },
                    { label: 'Description', value: viewing.description },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
