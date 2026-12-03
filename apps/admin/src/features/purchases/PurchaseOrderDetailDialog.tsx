import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PurchaseOrderDetail } from '@revotek/shared';
import { Ban, CheckCircle2, FileDown, History, Send } from 'lucide-react';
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
  statusBadgeVariant,
} from './purchase-helpers';

const PO_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'supplier', label: 'Supplier' },
  { id: 'items', label: 'Ordered Items' },
  { id: 'refs', label: 'Quotation / PR' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'grns', label: 'Delivery / GRNs' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'returns', label: 'Returns' },
  { id: 'revisions', label: 'Revisions & Docs' },
  { id: 'timeline', label: 'Timeline' },
] as const;

type PoTab = (typeof PO_TABS)[number]['id'];

export function PurchaseOrderDetailDialog({
  poId,
  open,
  onOpenChange,
}: {
  poId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [tab, setTab] = React.useState<PoTab>('overview');
  const [amendReason, setAmendReason] = React.useState('');
  const [amendNotes, setAmendNotes] = React.useState('');
  const [cancelReason, setCancelReason] = React.useState('');
  const [showAmendBox, setShowAmendBox] = React.useState(false);
  const [showCancelBox, setShowCancelBox] = React.useState(false);

  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const detailQuery = useQuery({
    queryKey: ['purchases', 'order-detail', poId],
    enabled: Boolean(poId) && open,
    queryFn: ({ signal }) =>
      apiGet<PurchaseOrderDetail>(`/purchases/orders/${poId}`, undefined, { signal }),
  });

  React.useEffect(() => {
    if (open) {
      setTab('overview');
      setShowAmendBox(false);
      setShowCancelBox(false);
    }
  }, [open, poId]);

  const approveMut = useMutation({
    mutationFn: () => apiPatch(`/purchases/orders/${poId}/approve`, {}),
    onSuccess: () => {
      toast.success('PO approved');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Approval failed', err.message),
  });

  const sendMut = useMutation({
    mutationFn: () =>
      apiPost<{ emailSent: boolean; emailWarning: string | null }>(`/purchases/orders/${poId}/send`, {}),
    onSuccess: (res) => {
      if (res.data.emailSent) toast.success('PO sent via SMTP');
      else toast.info('PO marked Sent to Supplier', res.data.emailWarning || 'Download PDF to share manually.');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Send failed', err.message),
  });

  const ackMut = useMutation({
    mutationFn: () => apiPost(`/purchases/orders/${poId}/acknowledge`, {}),
    onSuccess: () => {
      toast.success('Supplier acknowledgement recorded');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const amendMut = useMutation({
    mutationFn: () =>
      apiPost(`/purchases/orders/${poId}/amend`, {
        amendmentReason: amendReason,
        notes: amendNotes || undefined,
      }),
    onSuccess: () => {
      toast.success('PO amendment submitted for approval');
      setShowAmendBox(false);
      setAmendReason('');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Amendment failed', err.message),
  });

  const cancelMut = useMutation({
    mutationFn: () => apiPost(`/purchases/orders/${poId}/cancel`, { reason: cancelReason }),
    onSuccess: () => {
      toast.success('PO cancelled');
      setShowCancelBox(false);
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Cancel failed', err.message),
  });

  const d = detailQuery.data?.data;
  const canApprove = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.order.approve']);
  const canUpdate = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.order.update']);
  const canCancel = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.order.cancel']);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle>{d ? `${d.poNumber} (Rev ${d.currentRevision ?? 1}) — ${d.supplierName}` : 'Purchase Order'}</DialogTitle>
              <DialogDescription>
                {d ? `Date: ${d.orderDate} | Expected: ${d.expectedDate || 'TBD'} | Grand Total: ${formatInr(d.totalAmount)}` : 'Loading PO details...'}
              </DialogDescription>
            </div>
            {d && (
              <div className="flex items-center gap-2">
                <Badge variant={statusBadgeVariant(d.status)}>{formatStatusLabel(d.status)}</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void downloadPurchasePdf(`/purchases/orders/${d.id}/pdf`, d.poNumber)}
                >
                  <FileDown className="mr-1.5 h-3.5 w-3.5" /> PO PDF
                </Button>
              </div>
            )}
          </div>
        </DialogHeader>

        {detailQuery.isLoading || !d ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 border-b pb-2">
              {PO_TABS.map((t) => (
                <Button key={t.id} type="button" size="sm" variant={tab === t.id ? 'default' : 'ghost'} onClick={() => setTab(t.id)}>
                  {t.label}
                </Button>
              ))}
            </div>

            {tab === 'overview' && (
              <div className="grid gap-4 sm:grid-cols-3 text-sm">
                <div className="rounded-lg border p-3 space-y-1">
                  <p><strong>Subtotal:</strong> {formatInr(d.subtotalAmount)}</p>
                  <p><strong>Discount:</strong> {formatInr(d.discountAmount ?? 0)}</p>
                  <p><strong>Tax:</strong> {formatInr(d.taxAmount)}</p>
                  <p><strong>Shipping / Other:</strong> {formatInr(d.shippingCharges ?? 0)} / {formatInr(d.otherCharges ?? 0)}</p>
                  <p className="font-semibold text-primary"><strong>Grand Total:</strong> {formatInr(d.totalAmount)}</p>
                </div>
                <div className="rounded-lg border p-3 space-y-1">
                  <p><strong>Warehouse:</strong> {d.warehouseName || '—'}</p>
                  <p><strong>Department:</strong> {d.departmentName || '—'}</p>
                  <p><strong>Project:</strong> {d.projectName || d.projectCode || '—'}</p>
                  <p><strong>Delivery Address:</strong> {d.deliveryAddress || '—'}</p>
                </div>
                <div className="rounded-lg border p-3 space-y-1">
                  <p><strong>Payment Terms:</strong> {d.paymentTerms || '—'}</p>
                  <p><strong>Delivery Terms:</strong> {d.deliveryTerms || '—'}</p>
                  <p><strong>Warranty:</strong> {d.warrantyTerms || '—'}</p>
                  <p><strong>Notes:</strong> {d.notes || '—'}</p>
                </div>
              </div>
            )}

            {tab === 'supplier' && (
              <div className="rounded-lg border p-4 text-sm space-y-1">
                <p><strong>Supplier:</strong> {d.supplierName}</p>
                <p><strong>GSTIN:</strong> {d.supplierGstin || '—'}</p>
                <p><strong>Phone / Email:</strong> {d.supplierPhone || '—'} / {d.supplierEmail || '—'}</p>
              </div>
            )}

            {tab === 'items' && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">SKU & Item</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Received</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-right">GST %</th>
                      <th className="px-3 py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((l) => (
                      <tr key={l.id} className="border-b last:border-b-0">
                        <td className="px-3 py-2"><span className="font-mono text-xs">{l.itemSku}</span> — {l.itemName}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.orderedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.receivedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{Math.max(0, Number(l.orderedQuantity) - Number(l.receivedQuantity)).toFixed(2)}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatInr(l.unitCost)}</td>
                        <td className="px-3 py-2 text-right font-mono">{l.taxRate}%</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold">{formatInr(l.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'refs' && (
              <div className="rounded-lg border p-4 text-sm space-y-1">
                <p><strong>Purchase Request #:</strong> {d.prNumber || 'Direct PO'}</p>
                <p><strong>RFQ Reference #:</strong> {d.rfqNumber || '—'}</p>
                <p><strong>Sent Timestamp:</strong> {d.sentAt || 'Not sent'}</p>
                <p><strong>Supplier Acknowledged:</strong> {d.acknowledgedAt || 'Pending'}</p>
              </div>
            )}

            {tab === 'approvals' && (
              <div className="space-y-2">
                {d.approvals.map((a) => (
                  <div key={a.id} className="flex justify-between rounded-lg border p-3 text-sm">
                    <span>Level {a.level} ({a.approverRoleCode}) — {a.comments || 'Pending'}</span>
                    <Badge variant={statusBadgeVariant(a.decision)}>{formatStatusLabel(a.decision)}</Badge>
                  </div>
                ))}
                {d.approvals.length === 0 && <p className="text-sm text-muted-foreground">No approval queue entries.</p>}
              </div>
            )}

            {tab === 'grns' && (
              <div className="space-y-2">
                {d.grns.map((g) => (
                  <div key={g.id} className="flex justify-between rounded-lg border p-3 text-sm">
                    <span><span className="font-mono font-semibold">{g.grnNumber}</span> • {g.warehouseName} ({g.receivedDate})</span>
                    <Badge variant={statusBadgeVariant(g.status || 'completed')}>{formatStatusLabel(g.status || 'completed')}</Badge>
                  </div>
                ))}
                {d.grns.length === 0 && <p className="text-sm text-muted-foreground">No GRNs posted yet.</p>}
              </div>
            )}

            {tab === 'invoices' && (
              <div className="space-y-2">
                {d.invoices.map((i) => (
                  <div key={i.id} className="flex justify-between rounded-lg border p-3 text-sm">
                    <span><span className="font-mono font-semibold">{i.invoiceNumber}</span> (Bill {i.supplierBillNo}) — {formatInr(i.totalAmount)}</span>
                    <Badge variant={statusBadgeVariant(i.status)}>{formatStatusLabel(i.status)}</Badge>
                  </div>
                ))}
                {d.invoices.length === 0 && <p className="text-sm text-muted-foreground">No supplier invoices recorded yet.</p>}
              </div>
            )}

            {tab === 'returns' && (
              <div className="space-y-2">
                {d.returns.map((r) => (
                  <div key={r.id} className="flex justify-between rounded-lg border p-3 text-sm">
                    <span><span className="font-mono font-semibold">{r.returnNumber}</span> — {r.itemName} (Qty {r.quantity})</span>
                    <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>
                  </div>
                ))}
                {d.returns.length === 0 && <p className="text-sm text-muted-foreground">No purchase returns recorded.</p>}
              </div>
            )}

            {tab === 'revisions' && (
              <div className="space-y-2">
                {d.revisions.map((rev) => (
                  <div key={rev.revisionNumber} className="rounded-lg border p-3 text-sm">
                    <p className="font-semibold">Revision #{rev.revisionNumber} by {rev.changedByName}</p>
                    <p className="text-xs text-muted-foreground">Reason: {rev.amendmentReason} | Total: {formatInr(rev.previousTotal)} → {formatInr(rev.newTotal)}</p>
                  </div>
                ))}
                {d.revisions.length === 0 && <p className="text-sm text-muted-foreground">Initial PO Revision #1 (no post-approval amendments).</p>}
              </div>
            )}

            {tab === 'timeline' && (
              <div className="space-y-2">
                {d.activityTimeline.map((t, i) => (
                  <div key={i} className="flex justify-between rounded-lg border p-2.5 text-xs">
                    <span><strong>{t.actor}</strong> — {t.details}</span>
                    <span className="font-mono text-muted-foreground">{t.timestamp.slice(0, 16).replace('T', ' ')}</span>
                  </div>
                ))}
              </div>
            )}

            {showAmendBox && (
              <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
                <p className="text-xs font-semibold">PO Revision / Amendment (Requires Re-Approval)</p>
                <input
                  type="text"
                  className="w-full rounded border px-3 py-1.5 text-sm"
                  placeholder="Mandatory amendment reason (min 5 chars)..."
                  value={amendReason}
                  onChange={(e) => setAmendReason(e.target.value)}
                />
                <input
                  type="text"
                  className="w-full rounded border px-3 py-1.5 text-sm"
                  placeholder="Updated notes (optional)..."
                  value={amendNotes}
                  onChange={(e) => setAmendNotes(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowAmendBox(false)}>Cancel</Button>
                  <Button type="button" size="sm" disabled={amendMut.isPending || amendReason.trim().length < 5} onClick={() => amendMut.mutate()}>
                    Submit Amendment Revision
                  </Button>
                </div>
              </div>
            )}

            {showCancelBox && (
              <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-xs font-semibold text-destructive">Cancel Purchase Order</p>
                <input
                  type="text"
                  className="w-full rounded border px-3 py-1.5 text-sm"
                  placeholder="Mandatory cancellation reason (min 5 chars)..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowCancelBox(false)}>Close</Button>
                  <Button type="button" size="sm" variant="destructive" disabled={cancelMut.isPending || cancelReason.trim().length < 5} onClick={() => cancelMut.mutate()}>
                    Confirm Cancellation
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-t pt-3">
              {canApprove && (d.status === 'pending_approval' || d.status === 'draft') && (
                <Button type="button" size="sm" onClick={() => approveMut.mutate()}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve PO
                </Button>
              )}
              {canUpdate && (d.status === 'approved' || d.status === 'sent_to_supplier') && (
                <Button type="button" size="sm" variant="outline" onClick={() => sendMut.mutate()}>
                  <Send className="mr-1.5 h-4 w-4" /> Send to Supplier
                </Button>
              )}
              {canUpdate && d.status === 'sent_to_supplier' && (
                <Button type="button" size="sm" variant="outline" onClick={() => ackMut.mutate()}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> Mark Acknowledged
                </Button>
              )}
              {canUpdate && !['received', 'closed', 'cancelled'].includes(d.status) && (
                <Button type="button" size="sm" variant="outline" onClick={() => setShowAmendBox((s) => !s)}>
                  <History className="mr-1.5 h-4 w-4" /> Amend PO
                </Button>
              )}
              {canCancel && !['partially_received', 'received', 'closed', 'cancelled'].includes(d.status) && (
                <Button type="button" size="sm" variant="destructive" onClick={() => setShowCancelBox((s) => !s)}>
                  <Ban className="mr-1.5 h-4 w-4" /> Cancel PO
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
