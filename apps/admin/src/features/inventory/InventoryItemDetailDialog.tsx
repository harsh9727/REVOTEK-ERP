import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { InventoryItemDetail } from '@revotek/shared';
import { Download } from 'lucide-react';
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
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';
import { formatInr, formatStatusLabel, statusBadgeVariant } from './inventory-helpers';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'warehouses', label: 'Stock by Warehouse' },
  { id: 'purchases', label: 'Purchase History' },
  { id: 'inward', label: 'Stock Inward' },
  { id: 'issues', label: 'Material Issues' },
  { id: 'returns', label: 'Material Returns' },
  { id: 'transfers', label: 'Transfers' },
  { id: 'adjustments', label: 'Adjustments' },
  { id: 'serials', label: 'Serial & Batch' },
  { id: 'warranty', label: 'Warranty & Life' },
  { id: 'documents', label: 'Documents' },
  { id: 'timeline', label: 'Activity Timeline' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function InventoryItemDetailDialog({
  itemId,
  open,
  onOpenChange,
}: {
  itemId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [tab, setTab] = React.useState<TabId>('overview');
  const handleDownload = useRecordDownload();

  const detailQuery = useQuery({
    queryKey: ['inventory', 'item-detail', itemId],
    enabled: Boolean(itemId) && open,
    queryFn: ({ signal }) => apiGet<InventoryItemDetail>(`/inventory/items/${itemId}`, undefined, { signal }),
  });

  const d = detailQuery.data?.data;

  React.useEffect(() => {
    if (open) setTab('overview');
  }, [open, itemId]);

  const filterMovements = (fn: (m: InventoryItemDetail['movements'][number]) => boolean) =>
    (d?.movements ?? []).filter(fn);

  const renderMovementTable = (rows: InventoryItemDetail['movements'], emptyMsg: string) => (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-slate-900 text-left text-xs uppercase text-white">
            <th className="px-3 py-2">Movement #</th>
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2">Warehouse</th>
            <th className="px-3 py-2 text-right">Qty</th>
            <th className="px-3 py-2 text-right">Balance</th>
            <th className="px-3 py-2">Reference</th>
            <th className="px-3 py-2">Reason</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} className="border-b last:border-b-0">
              <td className="px-3 py-2 font-mono text-xs">{m.movementNumber}</td>
              <td className="px-3 py-2">
                <Badge variant={statusBadgeVariant(m.movementType)}>{formatStatusLabel(m.movementType)}</Badge>
              </td>
              <td className="px-3 py-2">{m.warehouseName}</td>
              <td className="px-3 py-2 text-right font-mono">{m.quantity}</td>
              <td className="px-3 py-2 text-right font-mono">{m.balanceAfter}</td>
              <td className="px-3 py-2 text-xs">{m.referenceNo || '—'}</td>
              <td className="px-3 py-2 text-xs text-muted-foreground">{m.reason || '—'}</td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                {emptyMsg}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle>{d ? `${d.sku} — ${d.name}` : 'Item 360° Profile'}</DialogTitle>
              <DialogDescription>
                {d
                  ? `${d.categoryName} | Tracking: ${d.trackingType?.toUpperCase() ?? 'QUANTITY'} | Unit: ${d.unitCode}`
                  : 'Loading complete item lifecycle and warehouse ledger...'}
              </DialogDescription>
            </div>
            {d && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownload('inventory_item', d.id, 'pdf', `${d.sku}_Item_360`)}
              >
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Export PDF
              </Button>
            )}
          </div>
        </DialogHeader>

        {detailQuery.isLoading || !d ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5 border-b pb-2">
              {TABS.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  size="sm"
                  variant={tab === t.id ? 'default' : 'ghost'}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </Button>
              ))}
            </div>

            {tab === 'overview' && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Stock Totals</p>
                  <p className="mt-1 font-semibold">On Hand: {d.totalOnHand} {d.unitCode}</p>
                  <p className="text-xs">Available: {d.totalAvailable ?? d.totalOnHand} | Reserved: {d.totalReserved ?? 0}</p>
                  <p className="text-xs text-destructive">Damaged Quarantine: {d.totalDamaged ?? 0}</p>
                </div>
                <div className="rounded-lg border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Commercial & Tax</p>
                  <p className="mt-1 font-semibold">WAC / Cost: {formatInr(d.unitCost)}</p>
                  <p className="text-xs">Selling Price: {d.sellingPrice ? formatInr(d.sellingPrice) : '—'}</p>
                  <p className="text-xs">HSN: {d.hsnCode || '—'} | GST: {d.gstRatePercent ?? '18'}%</p>
                </div>
                <div className="rounded-lg border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">Catalog & Supplier</p>
                  <p className="mt-1 font-semibold">Brand: {d.brand || '—'} {d.modelNumber ? `(${d.modelNumber})` : ''}</p>
                  <p className="text-xs">Reorder Level: {d.reorderLevel} (Min {d.minStock ?? '0'} / Max {d.maxStock ?? '0'})</p>
                  <p className="text-xs">Preferred Supplier: {d.preferredSupplierName || '—'}</p>
                </div>
                {d.description && (
                  <div className="rounded-lg border p-3 text-sm sm:col-span-3">
                    <p className="text-xs text-muted-foreground">Technical Specification / Notes</p>
                    <p className="mt-1">{d.description}</p>
                  </div>
                )}
              </div>
            )}

            {tab === 'warehouses' && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Warehouse</th>
                      <th className="px-3 py-2 text-right">On Hand</th>
                      <th className="px-3 py-2 text-right">Reserved</th>
                      <th className="px-3 py-2 text-right">Available</th>
                      <th className="px-3 py-2 text-right">Damaged</th>
                      <th className="px-3 py-2 text-right">In-Transit</th>
                      <th className="px-3 py-2 text-right">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.warehouseBalances.map((b) => (
                      <tr key={b.id} className="border-b last:border-b-0">
                        <td className="px-3 py-2 font-medium">{b.warehouseCode} — {b.warehouseName}</td>
                        <td className="px-3 py-2 text-right font-mono">{b.quantityOnHand}</td>
                        <td className="px-3 py-2 text-right font-mono">{b.reservedQty}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">{b.availableQty}</td>
                        <td className="px-3 py-2 text-right font-mono text-destructive">{b.damagedQty}</td>
                        <td className="px-3 py-2 text-right font-mono">{b.inTransitQty}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatInr(b.stockValue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'purchases' && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">PO #</th>
                      <th className="px-3 py-2">Date</th>
                      <th className="px-3 py-2">Supplier</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Received</th>
                      <th className="px-3 py-2 text-right">Unit Cost</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.purchaseHistory.map((p, idx) => (
                      <tr key={`${p.poNumber}-${idx}`} className="border-b last:border-b-0">
                        <td className="px-3 py-2 font-mono text-xs">{p.poNumber}</td>
                        <td className="px-3 py-2">{p.orderDate}</td>
                        <td className="px-3 py-2">{p.supplierName}</td>
                        <td className="px-3 py-2 text-right font-mono">{p.orderedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{p.receivedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{formatInr(p.unitCost)}</td>
                        <td className="px-3 py-2">
                          <Badge variant={statusBadgeVariant(p.status)}>{formatStatusLabel(p.status)}</Badge>
                        </td>
                      </tr>
                    ))}
                    {d.purchaseHistory.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                          No purchase order lines linked to this SKU yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'inward' &&
              renderMovementTable(
                filterMovements((m) => m.movementType === 'stock_in' && m.subType !== 'material_return'),
                'No GRN / stock inward movements found.',
              )}
            {tab === 'issues' &&
              renderMovementTable(
                filterMovements((m) => m.movementType === 'allocation' || m.movementType === 'stock_out'),
                'No material issues recorded for this item.',
              )}
            {tab === 'returns' &&
              renderMovementTable(
                filterMovements((m) => m.subType === 'material_return' || (m.reason ?? '').toLowerCase().includes('return')),
                'No material returns recorded for this item.',
              )}
            {tab === 'transfers' &&
              renderMovementTable(
                filterMovements((m) => m.movementType === 'transfer_out' || m.movementType === 'transfer_in'),
                'No warehouse transfers recorded for this item.',
              )}
            {tab === 'adjustments' &&
              renderMovementTable(
                filterMovements((m) => m.movementType === 'adjustment' || m.movementType === 'reversal'),
                'No stock adjustments or reversals recorded.',
              )}

            {tab === 'serials' && (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Serial / Batch</th>
                      <th className="px-3 py-2">Warehouse / Location</th>
                      <th className="px-3 py-2">Assigned / Installed</th>
                      <th className="px-3 py-2">Warranty Ends</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.serialBatches.map((s) => (
                      <tr key={s.id} className="border-b last:border-b-0">
                        <td className="px-3 py-2 font-mono text-xs">{s.serialNumber || s.batchNumber || '—'}</td>
                        <td className="px-3 py-2">{s.warehouseName || '—'}</td>
                        <td className="px-3 py-2 text-xs">
                          {[s.assignedEmployeeName, s.customerName, s.siteName, s.elevatorCode]
                            .filter(Boolean)
                            .join(' • ') || 'In Store'}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{s.warrantyEndDate || '—'}</td>
                        <td className="px-3 py-2">
                          <Badge variant={statusBadgeVariant(s.status)}>{formatStatusLabel(s.status)}</Badge>
                        </td>
                      </tr>
                    ))}
                    {d.serialBatches.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                          No serial or batch numbers registered for this item.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'warranty' && (
              <div className="rounded-lg border p-4 text-sm space-y-2">
                <p><strong>Standard Warranty Period:</strong> {d.warrantyMonths ?? 0} months</p>
                <p><strong>Tracking Method:</strong> {(d.trackingType ?? 'quantity').toUpperCase()}</p>
                <p><strong>Tracked Units Under Warranty:</strong> {d.serialBatches.filter((s) => Boolean(s.warrantyEndDate)).length}</p>
              </div>
            )}

            {tab === 'documents' && (
              <div className="rounded-lg border p-4 text-sm space-y-2">
                <p className="text-muted-foreground">
                  Download the live ERP Item 360 PDF or link spec sheets / warranty certificates from Document Management (`/documents/all`) under entity `inventory_item`.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleDownload('inventory_item', d.id, 'pdf', `${d.sku}_Spec_Summary`)}
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Download Item Summary PDF
                </Button>
              </div>
            )}

            {tab === 'timeline' &&
              renderMovementTable(d.movements, 'No activity timeline entries yet.')}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
