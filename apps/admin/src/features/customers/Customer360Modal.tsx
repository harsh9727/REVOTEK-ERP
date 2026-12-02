import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { type Customer360Profile } from '@revotek/shared';
import { Building2, Download, History } from 'lucide-react';
import { useRecordDownload } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiGet } from '@/lib/api/client';
import { formatLabel, INR_FORMATTER } from '@/features/crm/CrmBadges';

const CUSTOMER_360_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'contacts', label: 'Contacts' },
  { id: 'sites', label: 'Sites' },
  { id: 'elevators', label: 'Elevators' },
  { id: 'enquiries', label: 'Enquiries' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'quotations', label: 'Quotations' },
  { id: 'orders', label: 'Orders / Invoices' },
  { id: 'amc', label: 'AMC Contracts' },
  { id: 'service', label: 'Service History' },
  { id: 'complaints', label: 'Complaints' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'payments', label: 'Payments' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'timeline', label: 'Timeline & Comms' },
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
  const [tab, setTab] = React.useState<Customer360TabId>('overview');
  const handleRecordDownload = useRecordDownload();

  React.useEffect(() => {
    if (open) setTab('overview');
  }, [open, customerId]);

  const profileQuery = useQuery({
    queryKey: ['customers', '360', customerId],
    enabled: Boolean(open && customerId),
    queryFn: ({ signal }) =>
      apiGet<Customer360Profile>(`/customers/${customerId}/profile`, undefined, { signal }),
  });

  const p = profileQuery.data?.data;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-6xl flex-col overflow-hidden">
        <DialogHeader className="border-b pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <Building2 className="h-5 w-5 text-primary" />
                <span>{p ? `${p.customer.customerCode} — ${p.customer.companyName}` : 'Customer 360° Profile'}</span>
                {p?.customer.customerStatus ? (
                  <Badge variant={p.customer.isActive ? 'success' : 'secondary'}>
                    {formatLabel(p.customer.customerStatus)}
                  </Badge>
                ) : null}
              </DialogTitle>
              <DialogDescription>
                {p
                  ? `${p.customer.customerType.toUpperCase()} • ${p.sites.length} site(s) • ${p.elevators.length} elevator(s) • ${p.amcContracts.length} AMC(s)`
                  : 'Complete 360° customer lifecycle, assets, commercial history, and service relationship'}
              </DialogDescription>
            </div>
            {p ? (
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
                Export PDF
              </Button>
            ) : null}
          </div>

          <div className="mt-3 flex gap-1 overflow-x-auto pb-1">
            {CUSTOMER_360_TABS.map((t) => (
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
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 rounded-lg border p-4">
                    <h4 className="text-sm font-semibold">Account Details</h4>
                    <div className="grid grid-cols-2 gap-2">
                      <span className="text-muted-foreground">Code</span>
                      <span className="font-mono font-semibold">{p.customer.customerCode}</span>
                      <span className="text-muted-foreground">Type / Status</span>
                      <span>
                        {p.customer.customerType.toUpperCase()} /{' '}
                        {formatLabel(p.customer.customerStatus ?? 'active')}
                      </span>
                      <span className="text-muted-foreground">Primary Phone</span>
                      <span>{p.customer.primaryPhone}</span>
                      <span className="text-muted-foreground">Alternate / WhatsApp</span>
                      <span>
                        {[p.customer.alternatePhone, p.customer.whatsappNumber].filter(Boolean).join(' / ') || '—'}
                      </span>
                      <span className="text-muted-foreground">Email</span>
                      <span>{p.customer.email || '—'}</span>
                      <span className="text-muted-foreground">GSTIN / PAN</span>
                      <span>
                        {[p.customer.gstin, p.customer.pan].filter(Boolean).join(' / ') || '—'}
                      </span>
                      <span className="text-muted-foreground">Account Manager</span>
                      <span>{p.customer.accountManagerName ?? 'Unassigned'}</span>
                      <span className="text-muted-foreground">Billing Address</span>
                      <span>{p.customer.billingAddress || '—'}</span>
                      <span className="text-muted-foreground">City / State / PIN</span>
                      <span>
                        {[p.customer.city, p.customer.state, p.customer.postalCode].filter(Boolean).join(', ') || '—'}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {[
                      ['Contacts', p.contacts.length],
                      ['Sites', p.sites.length],
                      ['Elevators', p.elevators.length],
                      ['Enquiries', p.enquiries.length],
                      ['Opportunities', p.opportunities.length],
                      ['Quotations', p.quotations.length],
                      ['AMC Contracts', p.amcContracts.length],
                      ['Open/Past Complaints', p.complaints.length],
                      ['Payments Recorded', p.payments.length],
                    ].map(([k, v]) => (
                      <div key={String(k)} className="rounded-lg border p-3">
                        <p className="text-muted-foreground">{k}</p>
                        <p className="mt-1 text-lg font-bold">{v}</p>
                      </div>
                    ))}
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
                            {s.siteCode} — {s.siteName}
                          </p>
                          <p className="text-muted-foreground">
                            {s.address}, {s.city} • {s.floorsCount} floors • {s.elevatorsCount} lift(s)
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
                    <p className="text-muted-foreground">No elevators registered for this customer.</p>
                  ) : (
                    p.elevators.map((e) => (
                      <div key={e.id} className="flex items-center justify-between rounded border p-3">
                        <div>
                          <p className="font-semibold">
                            {e.elevatorCode} — {e.elevatorName} ({e.siteName})
                          </p>
                          <p className="text-muted-foreground">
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
                          {INR_FORMATTER.format(Number(q.totalAmount))} •{' '}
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
                    <p className="text-muted-foreground">No orders, contracts, or invoices yet.</p>
                  ) : (
                    p.orders.map((o) => (
                      <div key={o.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{o.documentNumber}</strong> ({formatLabel(o.documentType)}) —{' '}
                          {o.subject}
                        </span>
                        <span>
                          {INR_FORMATTER.format(Number(o.totalAmount))} •{' '}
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
                          {INR_FORMATTER.format(Number(a.contractValue))} •{' '}
                          <Badge variant="outline">{a.status.toUpperCase()}</Badge>
                        </span>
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

              {tab === 'payments' ? (
                <div className="space-y-2">
                  {p.payments.length === 0 ? (
                    <p className="text-muted-foreground">No payments recorded yet.</p>
                  ) : (
                    p.payments.map((pay) => (
                      <div key={pay.id} className="flex justify-between rounded border p-3">
                        <span>
                          <strong className="font-mono">{pay.receiptNumber}</strong> ({pay.paymentDate}) •{' '}
                          {formatLabel(pay.paymentMethod)}
                        </span>
                        <span className="font-semibold text-emerald-700">
                          {INR_FORMATTER.format(Number(pay.amount))}
                        </span>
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

              {tab === 'timeline' ? (
                <div className="space-y-3">
                  {p.communications.length > 0 ? (
                    <div className="space-y-2">
                      <h4 className="font-semibold">Communication Log</h4>
                      {p.communications.map((c) => (
                        <div key={c.id} className="rounded border p-2.5">
                          <div className="flex justify-between">
                            <Badge variant="outline">{formatLabel(c.communicationType)}</Badge>
                            <span className="text-muted-foreground">
                              {c.authorName ?? 'Staff'} • {c.communicationAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </div>
                          <p className="mt-1">{c.summary}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="space-y-2">
                    <h4 className="font-semibold">CRM &amp; Audit Activity Timeline</h4>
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
                </div>
              ) : null}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
