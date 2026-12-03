import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CUSTOMER_ADDRESS_TYPES,
  CUSTOMER_STATUSES,
  type Customer360Profile,
  type CustomerAddressType,
  type CustomerStatus,
} from '@revotek/shared';
import { Building2, Download, History, Shield, ShieldAlert } from 'lucide-react';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPost } from '@/lib/api/client';
import { fetchMediaSignedUrl } from '@/lib/media/cloudinary-upload';
import { useAuth } from '@/lib/auth/permissions';
import { formatLabel, INR_FORMATTER } from '@/features/crm/CrmBadges';

const CUSTOMER_360_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'basic', label: 'Basic Info' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'sites', label: 'Sites & Buildings' },
  { id: 'elevators', label: 'Elevators' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'quotations', label: 'Quotations' },
  { id: 'orders', label: 'Orders' },
  { id: 'amc', label: 'AMC Contracts' },
  { id: 'complaints', label: 'Complaints' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'service', label: 'Service History' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'payments', label: 'Payments' },
  { id: 'documents', label: 'Documents' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'communications', label: 'Communication History' },
  { id: 'timeline', label: 'Activity Timeline' },
] as const;

type Customer360TabId = (typeof CUSTOMER_360_TABS)[number]['id'];

export function Customer360Modal({
  customerId,
  open,
  onOpenChange,
}: {
  customerId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [tab, setTab] = React.useState<Customer360TabId>('overview');
  const handleRecordDownload = useRecordDownload();

  const [statusOpen, setStatusOpen] = React.useState(false);
  const [nextStatus, setNextStatus] = React.useState<CustomerStatus>('active');
  const [statusReason, setStatusReason] = React.useState('');

  const [addrType, setAddrType] = React.useState<CustomerAddressType>('communication');
  const [addrLine1, setAddrLine1] = React.useState('');
  const [addrCity, setAddrCity] = React.useState('');

  React.useEffect(() => {
    if (open) setTab('overview');
  }, [open, customerId]);

  const profileQuery = useQuery({
    queryKey: ['customers', '360', customerId],
    enabled: Boolean(open && customerId),
    queryFn: ({ signal }) =>
      apiGet<Customer360Profile>(`/customers/${customerId}/profile`, undefined, { signal }),
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      apiPost(`/customers/${customerId}/status`, {
        status: nextStatus,
        reason: statusReason.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Customer status updated');
      setStatusOpen(false);
      setStatusReason('');
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customers', '360', customerId] });
    },
    onError: (err) => toast.error('Status update failed', err.message),
  });

  const addAddressMutation = useMutation({
    mutationFn: () =>
      apiPost('/customers/addresses', {
        customerId,
        addressType: addrType,
        addressLine1: addrLine1,
        city: addrCity,
        isPrimary: false,
      }),
    onSuccess: () => {
      toast.success('Address added');
      setAddrLine1('');
      setAddrCity('');
      void queryClient.invalidateQueries({ queryKey: ['customers', '360', customerId] });
    },
    onError: (err) => toast.error('Failed to add address', err.message),
  });

  const p = profileQuery.data?.data;

  const visibleTabs = CUSTOMER_360_TABS.filter((t) => {
    if (!p) return true;
    if ((t.id === 'invoices' || t.id === 'payments') && !p.permissions.canViewFinance) return false;
    return true;
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-6xl flex-col overflow-hidden">
        <DialogHeader className="border-b pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <DialogTitle className="flex flex-wrap items-center gap-2 text-lg">
                <Building2 className="h-5 w-5 text-primary" />
                <span>{p ? `${p.customer.customerCode} — ${p.customer.companyName}` : 'Customer 360° Profile'}</span>
                {p?.customer.customerStatus ? (
                  <Badge
                    variant={
                      p.customer.customerStatus === 'blacklisted'
                        ? 'destructive'
                        : p.customer.isActive
                          ? 'success'
                          : 'secondary'
                    }
                  >
                    {formatLabel(p.customer.customerStatus)}
                  </Badge>
                ) : null}
                {p?.customer.isArchived ? <Badge variant="destructive">ARCHIVED</Badge> : null}
              </DialogTitle>
              <DialogDescription>
                {p
                  ? `${p.customer.customerType.toUpperCase()} • ${p.customer.contactPersonName ?? p.contacts[0]?.fullName ?? '—'} • ${p.customer.primaryPhone} • Mgr: ${p.customer.accountManagerName ?? 'Unassigned'} • Reg: ${p.customer.registrationDate ?? p.customer.createdAt.slice(0, 10)}`
                  : 'Complete 360° customer lifecycle, sites, elevators, AMC contracts, billing & service relationship'}
              </DialogDescription>
            </div>
            {p ? (
              <div className="flex flex-wrap items-center gap-2">
                {hasPermission('customers.update') ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setNextStatus((p.customer.customerStatus ?? 'active') as CustomerStatus);
                      setStatusOpen(true);
                    }}
                  >
                    Change Status
                  </Button>
                ) : null}
                {hasPermission('customers.export') || hasPermission('customers.read') ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void handleRecordDownload(
                        'customer',
                        p.customer.id,
                        'pdf',
                        `${p.customer.customerCode}_Customer_Profile`,
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF Dossier
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-3 flex gap-1 overflow-x-auto pb-1">
            {visibleTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  tab === t.id
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-3 text-xs">
          {profileQuery.isLoading || !p ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Loading Customer 360° dossier...</p>
          ) : (
            <>
              {tab === 'overview' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      ['Total Sites', p.overviewCards.totalSites],
                      ['Total Elevators', p.overviewCards.totalElevators],
                      ['Active AMCs', p.overviewCards.activeAmcContracts],
                      ['Open Complaints', `${p.overviewCards.openComplaints} / ${p.overviewCards.totalComplaints}`],
                      ['Total Quotations', p.overviewCards.totalQuotations],
                      ...(p.permissions.canViewFinance
                        ? [
                            ['Total Invoices', p.overviewCards.totalInvoices],
                            ['Outstanding', INR_FORMATTER.format(p.overviewCards.outstandingAmount)],
                            ['Total Received', INR_FORMATTER.format(p.financialSummary.totalReceived)],
                          ]
                        : []),
                    ].map(([k, v]) => (
                      <div key={String(k)} className="rounded-lg border p-3">
                        <p className="text-muted-foreground">{k}</p>
                        <p className="mt-1 text-lg font-bold">{v}</p>
                      </div>
                    ))}
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2 rounded-lg border p-4">
                      <h4 className="text-sm font-semibold">Primary Profile</h4>
                      <div className="grid grid-cols-2 gap-2">
                        <span className="text-muted-foreground">Account Code</span>
                        <span className="font-mono font-semibold">{p.customer.customerCode}</span>
                        <span className="text-muted-foreground">Customer Segment</span>
                        <span>{formatLabel(p.customer.customerType)}</span>
                        <span className="text-muted-foreground">Primary Phone</span>
                        <span>{p.customer.primaryPhone}</span>
                        <span className="text-muted-foreground">Email</span>
                        <span>{p.customer.email || '—'}</span>
                        <span className="text-muted-foreground">Account Manager</span>
                        <span>{p.customer.accountManagerName ?? 'Unassigned'}</span>
                        <span className="text-muted-foreground">Source</span>
                        <span>{p.customer.customerSource ?? '—'}</span>
                      </div>
                    </div>
                    <div className="space-y-2 rounded-lg border p-4">
                      <h4 className="text-sm font-semibold">Status Change History</h4>
                      {p.statusHistory.length === 0 ? (
                        <p className="text-muted-foreground">No status transitions recorded.</p>
                      ) : (
                        p.statusHistory.slice(0, 5).map((h) => (
                          <div key={h.id} className="flex justify-between border-b pb-1">
                            <span>
                              {h.previousStatus ? `${formatLabel(h.previousStatus)} → ` : ''}
                              <strong>{formatLabel(h.newStatus)}</strong>
                              {h.reason ? ` (${h.reason})` : ''}
                            </span>
                            <span className="text-muted-foreground">{h.changedAt.slice(0, 10)}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              {tab === 'basic' ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-lg border p-4 sm:grid-cols-3">
                    <div>
                      <p className="text-muted-foreground">Company / Customer Name</p>
                      <p className="font-semibold">{p.customer.companyName}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Category / Segment</p>
                      <p>{p.customer.customerCategory || formatLabel(p.customer.customerType)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Registration Date</p>
                      <p>{p.customer.registrationDate || p.customer.createdAt.slice(0, 10)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">GSTIN</p>
                      <p className="font-mono">{p.customer.gstin || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">PAN</p>
                      <p className="font-mono">{p.customer.pan || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Tax / Reg Details</p>
                      <p>{[p.customer.taxCategory, p.customer.businessRegDetails].filter(Boolean).join(' • ') || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Alternate Phone / WhatsApp</p>
                      <p>{[p.customer.alternatePhone, p.customer.whatsappNumber].filter(Boolean).join(' / ') || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Alternate Email</p>
                      <p>{p.customer.alternateEmail || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Preferred Channel</p>
                      <p>{formatLabel(p.customer.preferredMethod ?? 'phone')}</p>
                    </div>
                    <div className="sm:col-span-3">
                      <p className="text-muted-foreground">Billing Address</p>
                      <p>{p.customer.billingAddress || '—'}</p>
                    </div>
                    <div className="sm:col-span-3">
                      <p className="text-muted-foreground">
                        Communication Address {p.customer.sameAsBillingAddress ? '(Same as Billing)' : ''}
                      </p>
                      <p>{p.customer.communicationAddress || p.customer.billingAddress || '—'}</p>
                    </div>
                    {p.customer.notes ? (
                      <div className="sm:col-span-3">
                        <p className="text-muted-foreground">Internal Remarks</p>
                        <p>{p.customer.notes}</p>
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2 rounded-lg border p-4">
                    <h4 className="font-semibold">Registered Addresses</h4>
                    {p.addresses.map((a) => (
                      <div key={a.id} className="flex justify-between rounded border p-2">
                        <span>
                          <Badge variant="outline" className="mr-2">
                            {formatLabel(a.addressType)}
                          </Badge>
                          {a.addressLine1}, {a.city} {a.state ? `, ${a.state}` : ''} {a.postalCode ?? ''}
                        </span>
                        {a.isPrimary ? <Badge variant="success">Primary</Badge> : null}
                      </div>
                    ))}
                    {hasPermission('customers.update') ? (
                      <div className="grid gap-2 pt-2 sm:grid-cols-4">
                        <select
                          className="h-8 rounded border px-2"
                          value={addrType}
                          onChange={(e) => setAddrType(e.target.value as CustomerAddressType)}
                        >
                          {CUSTOMER_ADDRESS_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {formatLabel(t)}
                            </option>
                          ))}
                        </select>
                        <Input
                          className="h-8 sm:col-span-2"
                          placeholder="Add address line..."
                          value={addrLine1}
                          onChange={(e) => setAddrLine1(e.target.value)}
                        />
                        <div className="flex gap-1">
                          <Input
                            className="h-8"
                            placeholder="City"
                            value={addrCity}
                            onChange={(e) => setAddrCity(e.target.value)}
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={addrLine1.length < 2 || addrCity.length < 2 || addAddressMutation.isPending}
                            onClick={() => addAddressMutation.mutate()}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {tab === 'contacts' ? (
                <div className="space-y-2">
                  {p.contacts.length === 0 ? (
                    <p className="text-muted-foreground">No contacts added yet.</p>
                  ) : (
                    p.contacts.map((c) => (
                      <div key={c.id} className="flex items-center justify-between rounded border p-3">
                        <div>
                          <p className="font-semibold">
                            {c.fullName} {c.isPrimary ? <Badge variant="success">PRIMARY</Badge> : null}
                          </p>
                          <p className="text-muted-foreground">
                            {c.designation || 'Contact'} • {c.phone} • {c.email || 'No email'}
                          </p>
                        </div>
                        <span className="text-muted-foreground">{c.siteName ?? 'All Sites'}</span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'sites' ? (
                <div className="space-y-2">
                  {p.sites.length === 0 ? (
                    <p className="text-muted-foreground">No sites registered.</p>
                  ) : (
                    p.sites.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded border p-3">
                        <div>
                          <p className="font-semibold">
                            {s.siteCode} — {s.siteName} {s.buildingName ? `(${s.buildingName})` : ''}
                          </p>
                          <p className="text-muted-foreground">
                            {s.address}, {s.city} • {s.floorsCount} floors • {s.buildingsCount ?? 1} bldg(s) •{' '}
                            {s.elevatorsCount} lift(s)
                          </p>
                        </div>
                        <Badge variant={s.isActive ? 'success' : 'secondary'}>
                          {s.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'elevators' ? (
                <div className="space-y-2">
                  {p.elevators.length === 0 ? (
                    <p className="text-muted-foreground">No elevators registered.</p>
                  ) : (
                    p.elevators.map((e) => (
                      <div key={e.id} className="flex items-center justify-between rounded border p-3">
                        <div>
                          <p className="font-semibold">
                            {e.elevatorCode} — {e.elevatorName} ({e.siteName})
                          </p>
                          <p className="text-muted-foreground">
                            {e.brand ? `${e.brand} • ` : ''}
                            {e.makeModel} • {e.elevatorType} / {e.driveType} • {e.capacityKg}kg • {e.stopsCount} stops
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge variant="outline">{e.status.toUpperCase()}</Badge>
                          {e.amcStatus ? (
                            <p className="mt-1 text-[11px] text-emerald-700">AMC: {e.amcStatus}</p>
                          ) : null}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'enquiries' ? (
                <div className="space-y-2">
                  {p.enquiries.length === 0 ? (
                    <p className="text-muted-foreground">No enquiries linked.</p>
                  ) : (
                    p.enquiries.map((e) => (
                      <div key={e.id} className="flex justify-between rounded border p-3">
                        <span>
                          {e.enquiryNumber} • {formatLabel(e.enquiryType)} ({e.enquiryDate})
                        </span>
                        <span>
                          {INR_FORMATTER.format(Number(e.budget))} • <Badge variant="outline">{e.stage}</Badge>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'opportunities' ? (
                <div className="space-y-2">
                  {p.opportunities.length === 0 ? (
                    <p className="text-muted-foreground">No pipeline deals linked.</p>
                  ) : (
                    p.opportunities.map((o) => (
                      <div key={o.id} className="flex justify-between rounded border p-3">
                        <span>
                          {o.opportunityNumber} — {o.opportunityName}
                        </span>
                        <span>
                          {INR_FORMATTER.format(Number(o.estimatedValue))} •{' '}
                          <Badge variant="outline">{formatLabel(o.stage)}</Badge>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'quotations' ? (
                <div className="space-y-2">
                  {p.quotations.length === 0 ? (
                    <p className="text-muted-foreground">No quotations issued yet.</p>
                  ) : (
                    p.quotations.map((q) => (
                      <div key={q.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{q.documentNumber}</strong> — {q.subject} ({q.issueDate})
                        </span>
                        <span>
                          {p.permissions.canViewFinance ? INR_FORMATTER.format(Number(q.totalAmount)) : '—'} •{' '}
                          <Badge variant="outline">{formatLabel(q.status)}</Badge>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'orders' ? (
                <div className="space-y-2">
                  {p.orders.length === 0 ? (
                    <p className="text-muted-foreground">No signed contracts or work orders yet.</p>
                  ) : (
                    p.orders.map((o) => (
                      <div key={o.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{o.documentNumber}</strong> ({formatLabel(o.documentType)}) —{' '}
                          {o.subject} ({o.issueDate})
                        </span>
                        <span>
                          {p.permissions.canViewFinance ? INR_FORMATTER.format(Number(o.totalAmount)) : '—'} •{' '}
                          <Badge variant="outline">{formatLabel(o.status)}</Badge>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'amc' ? (
                <div className="space-y-2">
                  {p.amcContracts.length === 0 ? (
                    <p className="text-muted-foreground">No AMC contracts linked.</p>
                  ) : (
                    p.amcContracts.map((a) => (
                      <div key={a.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{a.contractNumber}</strong> ({formatLabel(a.planType)}) •{' '}
                          {a.startDate} to {a.endDate}
                        </span>
                        <span>
                          {p.permissions.canViewFinance ? INR_FORMATTER.format(Number(a.contractValue)) : '—'} •{' '}
                          <Badge variant="outline">{a.status.toUpperCase()}</Badge>
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'complaints' ? (
                <div className="space-y-2">
                  {p.complaints.length === 0 ? (
                    <p className="text-muted-foreground">No customer complaints recorded.</p>
                  ) : (
                    p.complaints.map((c) => (
                      <div key={c.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{c.complaintNumber}</strong> — {c.complaintTitle}
                        </span>
                        <Badge variant="outline">
                          {c.severity.toUpperCase()} / {formatLabel(c.status)}
                        </Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'tasks' ? (
                <div className="space-y-2">
                  {p.tasks.length === 0 ? (
                    <p className="text-muted-foreground">No tasks linked to this customer.</p>
                  ) : (
                    p.tasks.map((t) => (
                      <div key={t.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{t.taskNumber}</strong> — {t.title} (Due: {t.dueDate})
                        </span>
                        <Badge variant="outline">{formatLabel(t.status)}</Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'service' ? (
                <div className="space-y-2">
                  {p.serviceHistory.length === 0 ? (
                    <p className="text-muted-foreground">No elevator service logs recorded.</p>
                  ) : (
                    p.serviceHistory.map((sh) => (
                      <div key={sh.id} className="rounded border p-3">
                        <div className="flex justify-between font-semibold">
                          <span>
                            {sh.elevatorCode} — {sh.serviceType}
                          </span>
                          <span>{sh.serviceDate}</span>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {sh.summary} {sh.technicianName ? `• Tech: ${sh.technicianName}` : ''}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'invoices' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Total Sales</p>
                      <p className="font-bold">{INR_FORMATTER.format(p.financialSummary.totalSales)}</p>
                    </div>
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Total Invoiced</p>
                      <p className="font-bold">{INR_FORMATTER.format(p.financialSummary.totalInvoiced)}</p>
                    </div>
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Total Outstanding</p>
                      <p className="font-bold text-amber-600">
                        {INR_FORMATTER.format(p.financialSummary.totalOutstanding)}
                      </p>
                    </div>
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Last Invoice Date</p>
                      <p className="font-bold">{p.financialSummary.lastInvoiceDate ?? '—'}</p>
                    </div>
                  </div>
                  {p.invoices.map((inv) => (
                    <div key={inv.id} className="flex justify-between rounded border p-3">
                      <span>
                        <strong className="font-mono">{inv.documentNumber}</strong> — {inv.subject} ({inv.issueDate})
                      </span>
                      <span>
                        Billed: {INR_FORMATTER.format(Number(inv.totalAmount))} • Due:{' '}
                        <strong>{INR_FORMATTER.format(Number(inv.outstandingAmount))}</strong>{' '}
                        <Badge variant="outline">{formatLabel(inv.status)}</Badge>
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {tab === 'payments' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Total Received</p>
                      <p className="font-bold text-emerald-700">
                        {INR_FORMATTER.format(p.financialSummary.totalReceived)}
                      </p>
                    </div>
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Credit / Advance</p>
                      <p className="font-bold">{INR_FORMATTER.format(p.financialSummary.advancePayments)}</p>
                    </div>
                    <div className="rounded border p-2.5">
                      <p className="text-muted-foreground">Last Payment Date</p>
                      <p className="font-bold">{p.financialSummary.lastPaymentDate ?? '—'}</p>
                    </div>
                  </div>
                  {p.payments.map((pay) => (
                    <div key={pay.id} className="flex justify-between rounded border p-3">
                      <span>
                        <strong className="font-mono">{pay.receiptNumber}</strong> ({pay.paymentDate}) •{' '}
                        {formatLabel(pay.paymentMethod)}
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {INR_FORMATTER.format(Number(pay.amount))}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {tab === 'documents' ? (
                <div className="space-y-2">
                  {p.documents.length === 0 ? (
                    <p className="text-muted-foreground">No customer documents linked yet.</p>
                  ) : (
                    p.documents.map((doc) => (
                      <div key={doc.id} className="flex items-center justify-between rounded border p-3">
                        <div>
                          <p className="flex items-center gap-1 font-semibold">
                            <span className="font-mono">{doc.documentCode}</span> — {doc.documentName}
                            {doc.isConfidential ? <Shield className="h-3 w-3 text-amber-600" /> : null}
                          </p>
                          <p className="text-muted-foreground">
                            {formatLabel(doc.category)} • {doc.originalFilename}{' '}
                            {doc.expiryDate ? `• Expires: ${doc.expiryDate}` : ''}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            void fetchMediaSignedUrl(doc.mediaAssetId)
                              .then((res) => window.open(res.signedUrl, '_blank', 'noopener,noreferrer'))
                              .catch((err) =>
                                toast.error('Access denied', err instanceof Error ? err.message : 'Unable to open'),
                              );
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'followups' ? (
                <div className="space-y-2">
                  {p.followUps.length === 0 ? (
                    <p className="text-muted-foreground">No follow-ups recorded.</p>
                  ) : (
                    p.followUps.map((f) => (
                      <div key={f.id} className="flex justify-between rounded border p-3">
                        <span>
                          {formatLabel(f.followUpType)} • {f.scheduledAt.slice(0, 16).replace('T', ' ')} —{' '}
                          {f.outcome ?? 'Pending'}
                        </span>
                        <Badge variant="outline">{formatLabel(f.status)}</Badge>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'communications' ? (
                <div className="space-y-2">
                  {p.communications.length === 0 ? (
                    <p className="text-muted-foreground">No communication history recorded.</p>
                  ) : (
                    p.communications.map((c) => (
                      <div key={c.id} className="rounded border p-3">
                        <div className="flex justify-between">
                          <Badge variant="outline">{formatLabel(c.communicationType)}</Badge>
                          <span className="text-muted-foreground">
                            {c.authorName ?? 'Staff'} • {c.communicationAt.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                        <p className="mt-1">{c.summary}</p>
                      </div>
                    ))
                  )}
                </div>
              ) : null}

              {tab === 'timeline' ? (
                <div className="space-y-2">
                  {p.activityTimeline.length === 0 ? (
                    <p className="text-muted-foreground">No timeline events recorded.</p>
                  ) : (
                    p.activityTimeline.map((a) => (
                      <div key={a.id} className="flex items-start gap-2 rounded border p-2.5">
                        <History className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                        <div className="flex-1">
                          <p className="font-semibold">{a.action}</p>
                          {a.remarks ? <p className="text-muted-foreground">{a.remarks}</p> : null}
                        </div>
                        <span className="text-[11px] text-muted-foreground">
                          {a.actorName ?? 'System'} • {a.createdAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Change Customer Status Sub-Modal */}
        <Dialog open={statusOpen} onOpenChange={setStatusOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Change Customer Status
              </DialogTitle>
              <DialogDescription>
                Reasons are required when moving an account to Inactive, On Hold, or Blacklisted.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              <div>
                <Label>Target Status</Label>
                <select
                  className="mt-1 h-9 w-full rounded-md border bg-background px-2"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as CustomerStatus)}
                >
                  {CUSTOMER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {formatLabel(s)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label>Reason / Remarks</Label>
                <Input
                  className="mt-1"
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Provide reason for audit trail..."
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStatusOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate()}
              >
                Confirm Status
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
