import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseRequestDetail } from '@revotek/shared';
import { CheckCircle2, FileDown, Send, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/shared/ToastProvider';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  downloadPurchasePdf,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
  PR_TYPE_LABELS,
  statusBadgeVariant,
} from './purchase-helpers';

const PR_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'items', label: 'Requested Items' },
  { id: 'dept', label: 'Dept / Project' },
  { id: 'approvals', label: 'Approval History' },
  { id: 'rfqs', label: 'RFQs' },
  { id: 'pos', label: 'Purchase Orders' },
  { id: 'documents', label: 'Documents' },
  { id: 'timeline', label: 'Timeline' },
] as const;

type PrTab = (typeof PR_TABS)[number]['id'];

export function PurchaseRequestDetailDialog({
  prId,
  open,
  onOpenChange,
}: {
  prId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [tab, setTab] = React.useState<PrTab>('overview');
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const detailQuery = useQuery({
    queryKey: ['purchases', 'request-detail', prId],
    enabled: Boolean(prId) && open,
    queryFn: ({ signal }) =>
      apiGet<PurchaseRequestDetail>(`/purchases/requests/${prId}`, undefined, { signal }),
  });

  React.useEffect(() => {
    if (open) setTab('overview');
  }, [open, prId]);

  const submitMut = useMutation({
    mutationFn: () => apiPost(`/purchases/requests/${prId}/submit`, {}),
    onSuccess: () => {
      toast.success('PR submitted for approval');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Submit failed', err.message),
  });

  const decideMut = useMutation({
    mutationFn: (decision: 'approved' | 'rejected') =>
      apiPatch(`/purchases/requests/${prId}/decision`, { status: decision }),
    onSuccess: (_, dec) => {
      toast.success(`Purchase Request ${dec}`);
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Decision failed', err.message),
  });

  const d = detailQuery.data?.data;
  const canApprove = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.request.approve']);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle>{d ? `${d.requestNumber} — Purchase Request` : 'Purchase Request'}</DialogTitle>
              <DialogDescription>
                {d
                  ? `${d.departmentName || 'General'} • Priority: ${(d.priority || 'medium').toUpperCase()} • ${PR_TYPE_LABELS[d.requestType ?? 'general_purchase']}`
                  : 'Loading requisition profile...'}
              </DialogDescription>
            </div>
            {d && (
              <div className="flex items-center gap-2">
                <Badge variant={statusBadgeVariant(d.status)}>{formatStatusLabel(d.status)}</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void downloadPurchasePdf(`/purchases/requests/${d.id}/pdf`, d.requestNumber)}
                >
                  <FileDown className="mr-1.5 h-3.5 w-3.5" /> PR PDF
                </Button>
              </div>
            )}
          </div>
        </DialogHeader>

        {detailQuery.isLoading || !d ? (
          <Skeleton className="h-60 w-full" />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 border-b pb-2">
              {PR_TABS.map((t) => (
                <Button key={t.id} type="button" size="sm" variant={tab === t.id ? 'default' : 'ghost'} onClick={() => setTab(t.id)}>
                  {t.label}
                </Button>
              ))}
            </div>

            {tab === 'overview' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-lg border p-3 text-sm space-y-1">
                  <p><strong>Requested Date:</strong> {d.requestedDate}</p>
                  <p><strong>Required By:</strong> {d.requiredByDate}</p>
                  <p><strong>Est. Budget:</strong> {formatInr(d.estimatedBudget ?? 0)}</p>
                  <p><strong>Delivery Warehouse:</strong> {d.warehouseName || '—'}</p>
                </div>
                <div className="rounded-lg border p-3 text-sm space-y-1">
                  <p><strong>Justification:</strong> {d.justification || '—'}</p>
                  <p><strong>Notes:</strong> {d.notes}</p>
                </div>
              </div>
            )}

            {tab === 'items' && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2 text-right">Requested</th>
                      <th className="px-3 py-2 text-right">Approved</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Remaining</th>
                      <th className="px-3 py-2 text-right">Est. Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.items ?? []).map((l) => (
                      <tr key={l.id} className="border-b last:border-b-0">
                        <td className="px-3 py-2">{l.itemSku ? `${l.itemSku} — ` : ''}{l.itemName}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.requestedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.approvedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.orderedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-primary">{l.remainingQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatInr(l.estimatedUnitCost)}</td>
                      </tr>
                    ))}
                    {(d.items ?? []).length === 0 && (
                      <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No structured line items attached.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'dept' && (
              <div className="rounded-lg border p-4 text-sm grid gap-2 sm:grid-cols-2">
                <p><strong>Department:</strong> {d.departmentName || 'General'}</p>
                <p><strong>Project:</strong> {d.projectCode ? `${d.projectCode} — ${d.projectName}` : d.projectName || '—'}</p>
                <p><strong>Customer / Site:</strong> {[d.customerName, d.siteName].filter(Boolean).join(' • ') || '—'}</p>
                <p><strong>Elevator / Task / AMC:</strong> {[d.elevatorCode, d.taskNumber, d.amcContractNumber].filter(Boolean).join(' • ') || '—'}</p>
              </div>
            )}

            {tab === 'approvals' && (
              <div className="space-y-2">
                {d.approvals.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <div>
                      <p className="font-medium">Level {a.level} ({a.approverRoleCode})</p>
                      <p className="text-xs text-muted-foreground">{a.comments || 'Awaiting review'}</p>
                    </div>
                    <Badge variant={statusBadgeVariant(a.decision)}>{formatStatusLabel(a.decision)}</Badge>
                  </div>
                ))}
                {d.approvals.length === 0 && <p className="text-sm text-muted-foreground">No approval steps recorded.</p>}
              </div>
            )}

            {tab === 'rfqs' && (
              <div className="space-y-2">
                {d.rfqs.map((r) => (
                  <div key={r.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <span className="font-mono font-semibold">{r.rfqNumber} ({r.rfqDate})</span>
                    <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>
                  </div>
                ))}
                {d.rfqs.length === 0 && <p className="text-sm text-muted-foreground">No RFQs linked yet.</p>}
              </div>
            )}

            {tab === 'pos' && (
              <div className="space-y-2">
                {d.purchaseOrders.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                    <span><span className="font-mono font-semibold">{p.poNumber}</span> — {p.supplierName}</span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{formatInr(p.totalAmount)}</span>
                      <Badge variant={statusBadgeVariant(p.status)}>{formatStatusLabel(p.status)}</Badge>
                    </div>
                  </div>
                ))}
                {d.purchaseOrders.length === 0 && <p className="text-sm text-muted-foreground">Not converted to PO yet.</p>}
              </div>
            )}

            {tab === 'documents' && (
              <div className="rounded-lg border p-4 text-sm space-y-2">
                <p className="text-muted-foreground">Download official Purchase Request PDF or upload supporting quotes/specs inside Document Management.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void downloadPurchasePdf(`/purchases/requests/${d.id}/pdf`, d.requestNumber)}>
                  <FileDown className="mr-1.5 h-3.5 w-3.5" /> Download PR PDF
                </Button>
              </div>
            )}

            {tab === 'timeline' && (
              <div className="space-y-2">
                {d.activityTimeline.map((e, i) => (
                  <div key={i} className="flex justify-between rounded-lg border p-2.5 text-xs">
                    <span><strong>{e.actor}</strong> — {e.details}</span>
                    <span className="font-mono text-muted-foreground">{e.timestamp.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t pt-3">
              {d.status === 'draft' && (
                <Button type="button" size="sm" onClick={() => submitMut.mutate()}>
                  <Send className="mr-1.5 h-4 w-4" /> Submit for Approval
                </Button>
              )}
              {canApprove && (d.status === 'pending_approval' || d.status === 'submitted') && (
                <>
                  <Button type="button" size="sm" variant="destructive" onClick={() => decideMut.mutate('rejected')}>
                    <XCircle className="mr-1.5 h-4 w-4" /> Reject PR
                  </Button>
                  <Button type="button" size="sm" onClick={() => decideMut.mutate('approved')}>
                    <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve PR
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
