import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCrmSiteVisitSchema,
  SITE_VISIT_PURPOSES,
  SITE_VISIT_STATUSES,
  type CreateCrmSiteVisitInput,
  type CrmSiteVisitItem,
  type CustomerItem,
  type EmployeeItem,
  type LeadItem,
  type SiteItem,
} from '@revotek/shared';
import { MapPin, Plus } from 'lucide-react';
import { useForm, type Resolver } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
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
import { formatLabel } from './CrmBadges';

function downloadInspectionReportHtml(visit: CrmSiteVisitItem) {
  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>Site Inspection Report - ${visit.visitNumber}</title>
<style>
  body { font-family: Arial, sans-serif; color: #0f172a; max-width: 820px; margin: 24px auto; line-height: 1.5; }
  h1 { border-bottom: 2px solid #0f172a; padding-bottom: 8px; font-size: 20px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 12px 0; background: #f8fafc; padding: 12px; border: 1px solid #cbd5e1; }
  .section { margin-top: 16px; border: 1px solid #e2e8f0; padding: 12px; border-radius: 4px; }
  .label { font-weight: bold; font-size: 12px; color: #475569; text-transform: uppercase; }
</style>
</head>
<body>
  <h1>REVOTEK ELEVATORS — SALES SITE INSPECTION REPORT (${visit.visitNumber})</h1>
  <div class="grid">
    <div><span class="label">Visit Date & Time:</span><br>${visit.visitDate} ${visit.visitTime ?? ''}</div>
    <div><span class="label">Purpose & Status:</span><br>${formatLabel(visit.purpose)} (${formatLabel(visit.status)})</div>
    <div><span class="label">Customer / Lead:</span><br>${visit.customerName ?? visit.leadNumber ?? 'Prospect'}</div>
    <div><span class="label">Site Name:</span><br>${visit.siteName ?? '—'}</div>
    <div><span class="label">Lead Inspector:</span><br>${visit.assignedEmployeeName ?? '—'}</div>
    <div><span class="label">Supporting Engineer:</span><br>${visit.supportingEmployeeName ?? '—'}</div>
  </div>
  <div class="section"><div class="label">Building & Elevator Specifications</div><p>${visit.buildingInfo ?? '—'}<br>${visit.elevatorInfo ?? ''}</p></div>
  <div class="section"><div class="label">Customer Requirements</div><p>${visit.customerRequirements ?? '—'}</p></div>
  <div class="section"><div class="label">Existing Condition & Technical Observations</div><p>${visit.existingCondition ?? '—'}<br>${visit.technicalObservations ?? ''}</p></div>
  <div class="section"><div class="label">Required Work & Estimated Material</div><p>${visit.requiredWork ?? '—'}<br>${visit.estimatedMaterial ?? ''}</p></div>
  <div class="section"><div class="label">Recommendation & Next Action</div><p>${visit.recommendation ?? '—'}<br><strong>Next:</strong> ${visit.nextAction ?? '—'}</p></div>
</body></html>`;
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${visit.visitNumber}_Site_Inspection_Report.html`;
  a.click();
  URL.revokeObjectURL(url);
}

export function CrmSiteVisitsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CrmSiteVisitItem | null>(null);
  const [viewing, setViewing] = React.useState<CrmSiteVisitItem | null>(null);

  const visitsQuery = useQuery({
    queryKey: ['crm', 'site-visits'],
    queryFn: ({ signal }) => apiGet<CrmSiteVisitItem[]>('/crm/site-visits', undefined, { signal }),
  });

  const leadsQuery = useQuery({
    queryKey: ['crm', 'leads', 'sv-lookup'],
    queryFn: () => apiGet<LeadItem[]>('/crm/leads', { page: 1, pageSize: 100 }),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'sv-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const sitesQuery = useQuery({
    queryKey: ['customers', 'sites', 'sv-lookup'],
    queryFn: () => apiGet<SiteItem[]>('/customers/sites'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'sv-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateCrmSiteVisitInput>({
    resolver: zodResolver(createCrmSiteVisitSchema) as unknown as Resolver<CreateCrmSiteVisitInput>,
    defaultValues: {
      visitDate: new Date().toISOString().slice(0, 10),
      visitTime: '11:00',
      purpose: 'technical_inspection',
      status: 'scheduled',
      buildingInfo: '',
      elevatorInfo: '',
      customerRequirements: '',
      existingCondition: '',
      technicalObservations: '',
      requiredWork: '',
      estimatedMaterial: '',
      recommendation: '',
      nextAction: '',
      photoMediaIds: [],
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateCrmSiteVisitInput) =>
      editing ? apiPatch(`/crm/site-visits/${editing.id}`, payload) : apiPost('/crm/site-visits', payload),
    onSuccess: () => {
      toast.success(editing ? 'Site visit updated' : 'Site visit scheduled');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['crm', 'site-visits'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<CrmSiteVisitItem>[] = [
    {
      key: 'visitNumber',
      header: 'Visit #',
      exportValue: (r) => r.visitNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.visitNumber}</span>,
    },
    {
      key: 'visitDate',
      header: 'Schedule',
      exportValue: (r) => `${r.visitDate} ${r.visitTime ?? ''}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.visitDate}</p>
          <p className="text-xs text-muted-foreground">{r.visitTime || 'TBD'}</p>
        </div>
      ),
    },
    {
      key: 'purpose',
      header: 'Target & Purpose',
      exportValue: (r) => `${r.customerName ?? r.leadNumber ?? ''} - ${r.purpose}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.customerName || r.leadNumber || r.siteName || 'Site Survey'}</p>
          <p className="text-xs text-muted-foreground">{formatLabel(r.purpose)}</p>
        </div>
      ),
    },
    {
      key: 'assignedEmployeeName',
      header: 'Engineer',
      exportValue: (r) => r.assignedEmployeeName ?? 'Unassigned',
      render: (r) => r.assignedEmployeeName ?? 'Unassigned',
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={r.status === 'completed' ? 'success' : r.status === 'cancelled' ? 'destructive' : 'warning'}>
          {formatLabel(r.status)}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Site Visits & Technical Inspections"
        description="Coordinate shaft surveys, modernization audits, AMC pre-inspections, and technical reports."
        actions={
          hasPermission('leads.update') ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset();
                setOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Schedule Site Visit
            </Button>
          ) : null
        }
      />

      <DataTable
        data={visitsQuery.data?.data ?? []}
        columns={columns}
        isLoading={visitsQuery.isLoading}
        isFetching={visitsQuery.isFetching}
        onRefresh={() => void visitsQuery.refetch()}
        searchPlaceholder="Search visit #, lead, site..."
        exportFilename="revotek-crm-site-visits"
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              leadId: r.leadId ?? '',
              customerId: r.customerId ?? '',
              siteId: r.siteId ?? '',
              visitDate: r.visitDate,
              visitTime: r.visitTime ?? '',
              assignedEmployeeId: r.assignedEmployeeId ?? '',
              purpose: r.purpose,
              status: r.status,
              buildingInfo: r.buildingInfo ?? '',
              elevatorInfo: r.elevatorInfo ?? '',
              customerRequirements: r.customerRequirements ?? '',
              existingCondition: r.existingCondition ?? '',
              technicalObservations: r.technicalObservations ?? '',
              requiredWork: r.requiredWork ?? '',
              estimatedMaterial: r.estimatedMaterial ?? '',
              recommendation: r.recommendation ?? '',
              nextAction: r.nextAction ?? '',
              photoMediaIds: [],
            });
            setOpen(true);
          },
          canEdit: hasPermission('leads.update'),
          extraActions: [
            {
              label: 'Inspection Report',
              onClick: (r) => downloadInspectionReportHtml(r),
            },
          ],
        }}
        emptyTitle="No site visits scheduled"
        emptyDescription="Schedule technical inspections for leads, AMC audits, or modernization quotes."
        emptyAction={
          hasPermission('leads.update') ? (
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
              <MapPin className="h-4 w-4" />
              Schedule Visit
            </Button>
          ) : null
        }
      />

      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Update ${editing.visitNumber}` : 'Schedule Technical Site Visit'}</DialogTitle>
            <DialogDescription>Assign sales/service engineers and capture inspection observations.</DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <DatePickerField control={form.control} name="visitDate" label="Visit Date" required />
              <TextInputField control={form.control} name="visitTime" label="Visit Time (HH:MM)" />
              <SelectField
                control={form.control}
                name="purpose"
                label="Visit Purpose"
                options={SITE_VISIT_PURPOSES.map((p) => ({ label: formatLabel(p), value: p }))}
              />
              <SelectField
                control={form.control}
                name="leadId"
                label="Lead"
                options={(leadsQuery.data?.data ?? []).map((l) => ({
                  label: `${l.leadNumber} — ${l.contactName}`,
                  value: l.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <SelectField
                control={form.control}
                name="siteId"
                label="Site"
                options={(sitesQuery.data?.data ?? []).map((s) => ({ label: s.siteName, value: s.id }))}
              />
              <SelectField
                control={form.control}
                name="assignedEmployeeId"
                label="Assigned Inspector"
                options={(employeesQuery.data?.data ?? []).map((e) => ({ label: e.fullName, value: e.id }))}
              />
              <SelectField
                control={form.control}
                name="status"
                label="Status"
                options={SITE_VISIT_STATUSES.map((s) => ({ label: formatLabel(s), value: s }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextareaField control={form.control} name="buildingInfo" label="Building / Shaft Info" />
              <TextareaField control={form.control} name="elevatorInfo" label="Elevator Details" />
              <TextareaField control={form.control} name="technicalObservations" label="Technical Observations" />
              <TextareaField control={form.control} name="requiredWork" label="Required Work & Material" />
              <TextareaField control={form.control} name="recommendation" label="Recommendation" />
              <TextareaField control={form.control} name="nextAction" label="Next Action" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : 'Save Site Visit'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.visitNumber} — Site Inspection` : 'Site Visit'}
        sections={
          viewing
            ? [
                {
                  title: 'Inspection Summary',
                  fields: [
                    { label: 'Date / Time', value: `${viewing.visitDate} ${viewing.visitTime ?? ''}` },
                    { label: 'Purpose', value: formatLabel(viewing.purpose) },
                    { label: 'Inspector', value: viewing.assignedEmployeeName },
                    { label: 'Building Info', value: viewing.buildingInfo },
                    { label: 'Observations', value: viewing.technicalObservations },
                    { label: 'Required Work', value: viewing.requiredWork },
                    { label: 'Recommendation', value: viewing.recommendation },
                    { label: 'Next Action', value: viewing.nextAction },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
