import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  PurchaseRfqRecord,
  QuotationComparisonRecord,
  SupplierPerformanceRecord,
  SupplierQuotationRecord,
} from '@revotek/shared';
import { Award, CheckCircle2, FileDown, Scale } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import {
  downloadPurchasePdf,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
  statusBadgeVariant,
} from './purchase-helpers';

export function QuotationComparisonPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCompare, setOpenCompare] = React.useState(false);
  const [selectedRfqId, setSelectedRfqId] = React.useState<string>('');
  const [title, setTitle] = React.useState('');
  const [reasonsByItem, setReasonsByItem] = React.useState<Record<string, string>>({});
  const [pickedByItem, setPickedByItem] = React.useState<Record<string, { quoteId: string; qItemId: string }>>({});
  const [viewing, setViewing] = React.useState<QuotationComparisonRecord | null>(null);

  const compQuery = useQuery({
    queryKey: ['purchases', 'comparisons'],
    queryFn: () => apiGet<QuotationComparisonRecord[]>('/purchases/quotation-comparisons'),
  });
  const rfqsQuery = useQuery({
    queryKey: ['purchases', 'rfqs-comp'],
    queryFn: () => apiGet<PurchaseRfqRecord[]>('/purchases/rfqs'),
  });
  const quotesQuery = useQuery({
    queryKey: ['purchases', 'quotes-comp'],
    queryFn: () => apiGet<SupplierQuotationRecord[]>('/purchases/quotations'),
  });
  const perfQuery = useQuery({
    queryKey: ['purchases', 'perf-comp'],
    queryFn: () => apiGet<SupplierPerformanceRecord[]>('/purchases/supplier-performance'),
  });

  const quotes = React.useMemo(
    () =>
      (quotesQuery.data?.data ?? []).filter((q) =>
        selectedRfqId ? q.rfqId === selectedRfqId : true,
      ),
    [quotesQuery.data, selectedRfqId],
  );
  const perfMap = React.useMemo(
    () => new Map((perfQuery.data?.data ?? []).map((p) => [p.supplierId, p])),
    [perfQuery.data],
  );

  // Group quoted items side by side by itemName
  const groupedItems = React.useMemo(() => {
    const map = new Map<
      string,
      Array<{
        quote: SupplierQuotationRecord;
        qItem: SupplierQuotationRecord['items'][number];
        unitPriceNum: number;
      }>
    >();
    for (const q of quotes) {
      for (const qi of q.items) {
        const list = map.get(qi.itemName) ?? [];
        list.push({ quote: q, qItem: qi, unitPriceNum: Number(qi.unitPrice) });
        map.set(qi.itemName, list);
      }
    }
    return Array.from(map.entries()).map(([itemName, offers]) => {
      const minPrice = Math.min(...offers.map((o) => o.unitPriceNum));
      return { itemName, minPrice, offers };
    });
  }, [quotes]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const selections = groupedItems
        .map((group) => {
          const picked = pickedByItem[group.itemName];
          if (!picked) return null;
          const match = group.offers.find(
            (o) => o.quote.id === picked.quoteId && o.qItem.id === picked.qItemId,
          );
          if (!match) return null;
          const isLowest = match.unitPriceNum <= group.minPrice + 0.001;
          return {
            quotationId: match.quote.id,
            quotationItemId: match.qItem.id,
            supplierId: match.quote.supplierId,
            itemId: match.qItem.itemId,
            itemName: group.itemName,
            selectedQuantity: Number(match.qItem.offeredQuantity),
            unitPrice: Number(match.qItem.unitPrice),
            lineTotal: Number(match.qItem.lineTotal),
            isLowestPrice: isLowest,
            selectionReason: reasonsByItem[group.itemName] || '',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      return apiPost('/purchases/quotation-comparisons', {
        rfqId: selectedRfqId || null,
        title: title.trim() || `Vendor Comparison ${new Date().toISOString().slice(0, 10)}`,
        selections,
      });
    },
    onSuccess: () => {
      toast.success('Supplier comparison approved and quotations locked');
      setOpenCompare(false);
      setPickedByItem({});
      setReasonsByItem({});
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Selection failed', err.message),
  });

  const canSelect = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.supplier.select']);

  const columns: DataTableColumn<QuotationComparisonRecord>[] = [
    { key: 'comparisonNumber', header: 'Comparison #', exportValue: (r) => r.comparisonNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.comparisonNumber}</span> },
    { key: 'title', header: 'Title', exportValue: (r) => r.title, render: (r) => <span className="font-medium">{r.title}</span> },
    { key: 'rfqNumber', header: 'RFQ #', exportValue: (r) => r.rfqNumber ?? '—', render: (r) => <span className="font-mono text-xs">{r.rfqNumber || '—'}</span> },
    { key: 'selections', header: 'Winners Selected', exportValue: (r) => r.selections.length, render: (r) => <Badge variant="outline">{r.selections.length} line(s)</Badge> },
    { key: 'status', header: 'Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quotation Comparison"
        description="Compare supplier quotations side by side on unit cost, GST, delivery lead time, warranty, and supplier rating — with mandatory justification for non-lowest bids."
        actions={
          canSelect ? (
            <Button type="button" onClick={() => setOpenCompare(true)}>
              <Scale className="mr-1.5 h-4 w-4" /> Compare & Select Suppliers
            </Button>
          ) : null
        }
      />

      <DataTable
        data={compQuery.data?.data ?? []}
        columns={columns}
        isLoading={compQuery.isLoading}
        isError={compQuery.isError}
        errorMessage={compQuery.error?.message}
        onRetry={() => void compQuery.refetch()}
        onRefresh={() => void compQuery.refetch()}
        rowActions={[
          { label: 'View Selected Bids', onClick: (r) => setViewing(r) },
          {
            label: 'Download Comparison PDF',
            onClick: (r) =>
              void downloadPurchasePdf(
                `/purchases/quotation-comparisons/${r.id}/pdf`,
                r.comparisonNumber,
              ),
          },
        ]}
        exportFilename="revotek-quotation-comparisons"
        emptyTitle="No quotation comparisons saved yet"
        emptyDescription="Compare submitted supplier quotes to evaluate lowest vs best-value suppliers."
      />

      <Dialog open={openCompare} onOpenChange={setOpenCompare}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Side-by-Side Quotation Comparison Matrix</DialogTitle>
            <DialogDescription>
              Lowest price per item is highlighted automatically. If selecting a higher-priced bid, you must specify the commercial or quality reason.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Comparison Title</label>
              <input
                type="text"
                className="w-full rounded-md border px-3 py-2 text-sm"
                placeholder="Traction Motor Vendor Selection - Dec 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Filter by RFQ (Optional)</label>
              <select
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={selectedRfqId}
                onChange={(e) => setSelectedRfqId(e.target.value)}
              >
                <option value="">All Submitted Quotations</option>
                {(rfqsQuery.data?.data ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.rfqNumber} ({r.rfqDate})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-4">
            {groupedItems.map((group) => {
              const picked = pickedByItem[group.itemName];
              const pickedOffer = group.offers.find(
                (o) => o.quote.id === picked?.quoteId && o.qItem.id === picked?.qItemId,
              );
              const needsJustification = pickedOffer && pickedOffer.unitPriceNum > group.minPrice + 0.001;

              return (
                <Card key={group.itemName}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{group.itemName}</CardTitle>
                    <CardDescription>Lowest quoted unit rate: {formatInr(group.minPrice)}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {group.offers.map((offer) => {
                        const isLowest = offer.unitPriceNum <= group.minPrice + 0.001;
                        const isPicked =
                          picked?.quoteId === offer.quote.id && picked?.qItemId === offer.qItem.id;
                        const perf = perfMap.get(offer.quote.supplierId);

                        return (
                          <button
                            key={offer.qItem.id}
                            type="button"
                            onClick={() =>
                              setPickedByItem((prev) => ({
                                ...prev,
                                [group.itemName]: { quoteId: offer.quote.id, qItemId: offer.qItem.id },
                              }))
                            }
                            className={`rounded-lg border p-3 text-left text-xs transition-all ${
                              isPicked
                                ? 'border-primary bg-primary/5 ring-2 ring-primary'
                                : 'hover:border-slate-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-sm">{offer.quote.supplierName}</span>
                              {isLowest && (
                                <Badge variant="success" className="gap-1 text-[10px]">
                                  <Award className="h-3 w-3" /> Lowest
                                </Badge>
                              )}
                            </div>
                            <p className="mt-1 font-mono text-sm font-bold">{formatInr(offer.qItem.unitPrice)} / unit</p>
                            <p className="text-muted-foreground">Line Total: {formatInr(offer.qItem.lineTotal)} (GST {offer.qItem.taxRate}%)</p>
                            <p className="mt-1 text-muted-foreground">
                              Lead: {offer.quote.deliveryDays}d • Terms: {offer.quote.paymentTerms || 'Std'}
                            </p>
                            <p className="text-muted-foreground">
                              Rating: {perf?.manualRating ?? 'N/A'} | On-Time: {perf?.onTimeDeliveryPercent !== null && perf?.onTimeDeliveryPercent !== undefined ? `${perf.onTimeDeliveryPercent}%` : 'N/A'}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {needsJustification && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-amber-700">
                          Mandatory Justification (Non-Lowest Bid Selected)
                        </label>
                        <input
                          type="text"
                          className="w-full rounded-md border border-amber-400 px-3 py-1.5 text-sm"
                          placeholder="Faster lead time / OEM warranty / lower historical rejection rate..."
                          value={reasonsByItem[group.itemName] || ''}
                          onChange={(e) =>
                            setReasonsByItem((prev) => ({
                              ...prev,
                              [group.itemName]: e.target.value,
                            }))
                          }
                        />
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
            {groupedItems.length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No supplier quotations found to compare. Record supplier quotations first.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpenCompare(false)}>Cancel</Button>
            <Button
              type="button"
              disabled={saveMutation.isPending || Object.keys(pickedByItem).length === 0}
              onClick={() => saveMutation.mutate()}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve Selection & Lock Quotes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.comparisonNumber} — ${viewing.title}` : 'Comparison'}
        sections={
          viewing
            ? [
                {
                  title: 'Winning Selections & Justifications',
                  fields: viewing.selections.map((s) => ({
                    label: s.itemName,
                    value: `${s.supplierName} (${s.quotationCode}) — ${formatInr(s.unitPrice)} × ${s.selectedQuantity} = ${formatInr(s.lineTotal)} | ${s.isLowestPrice ? 'Lowest Price' : `Non-Lowest Reason: ${s.selectionReason}`}`,
                  })),
                },
              ]
            : []
        }
      >
        {viewing && (
          <div className="mt-4 border-t pt-4">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void downloadPurchasePdf(
                  `/purchases/quotation-comparisons/${viewing.id}/pdf`,
                  viewing.comparisonNumber,
                )
              }
            >
              <FileDown className="mr-1.5 h-4 w-4" /> Download Comparison PDF
            </Button>
          </div>
        )}
      </RecordDetailDialog>
    </div>
  );
}
