import * as React from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { WarehouseItem, WarehouseStockBalanceItem } from '@revotek/shared';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiGet } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatInr, hasAnyPerm } from './inventory-helpers';

export function InventoryStockOverviewPage() {
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    warehouseId: 'all',
    lowStockOnly: 'all',
  });
  const [reconciling, setReconciling] = React.useState(false);

  const stockQuery = useQuery({
    queryKey: ['inventory', 'stock', filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<WarehouseStockBalanceItem[]>(
        '/inventory/stock',
        {
          warehouseId:
            typeof filterValues.warehouseId === 'string' && filterValues.warehouseId !== 'all'
              ? filterValues.warehouseId
              : undefined,
          lowStockOnly: filterValues.lowStockOnly === 'true' ? true : undefined,
        },
        { signal },
      ),
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const res = await apiGet<{ checkedCount: number; mismatchCount: number }>('/inventory/reconcile');
      const d = res.data;
      if (d.mismatchCount === 0) {
        toast.success('Ledger verified', `Checked ${d.checkedCount} warehouse balances — 0 mismatches.`);
      } else {
        toast.error('Variance detected', `${d.mismatchCount} balances differ from ledger sum.`);
      }
    } catch (err) {
      toast.error('Reconciliation failed', (err as Error).message);
    } finally {
      setReconciling(false);
    }
  };

  const columns: DataTableColumn<WarehouseStockBalanceItem>[] = [
    {
      key: 'itemSku',
      header: 'SKU',
      exportValue: (r) => r.itemSku,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.itemSku}</span>,
    },
    {
      key: 'itemName',
      header: 'Item',
      exportValue: (r) => r.itemName,
      render: (r) => (
        <div>
          <p className="font-medium">{r.itemName}</p>
          <p className="text-xs text-muted-foreground">{r.categoryName}</p>
        </div>
      ),
    },
    {
      key: 'warehouseName',
      header: 'Warehouse',
      exportValue: (r) => `${r.warehouseCode} - ${r.warehouseName}`,
      render: (r) => (
        <div>
          <p className="font-medium">{r.warehouseName}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.warehouseCode}</p>
        </div>
      ),
    },
    {
      key: 'quantityOnHand',
      header: 'On Hand',
      exportValue: (r) => `${r.quantityOnHand} ${r.unitCode}`,
      render: (r) => <span className="font-mono font-semibold">{r.quantityOnHand} {r.unitCode}</span>,
    },
    {
      key: 'reservedQty',
      header: 'Reserved',
      exportValue: (r) => r.reservedQty,
      render: (r) => <span className="font-mono text-xs text-amber-700">{r.reservedQty}</span>,
    },
    {
      key: 'availableQty',
      header: 'Available',
      exportValue: (r) => r.availableQty,
      render: (r) => <span className="font-mono font-semibold text-emerald-700">{r.availableQty}</span>,
    },
    {
      key: 'damagedQty',
      header: 'Damaged / In-Transit',
      exportValue: (r) => `D:${r.damagedQty} / T:${r.inTransitQty}`,
      render: (r) => (
        <span className="font-mono text-xs">
          Damaged: {r.damagedQty} / Transit: {r.inTransitQty}
        </span>
      ),
    },
    {
      key: 'stockValue',
      header: 'WAC Value',
      exportValue: (r) => r.stockValue,
      render: (r) => <span className="font-mono text-xs">{formatInr(r.stockValue)}</span>,
    },
    {
      key: 'isLowStock',
      header: 'Status',
      exportValue: (r) => (r.isOutOfStock ? 'Out of Stock' : r.isLowStock ? 'Low Stock' : 'Healthy'),
      render: (r) =>
        r.isOutOfStock ? (
          <Badge variant="destructive" className="gap-1">
            <ShieldAlert className="h-3 w-3" />
            Out of Stock
          </Badge>
        ) : r.isLowStock ? (
          <Badge variant="warning" className="gap-1">
            <AlertTriangle className="h-3 w-3" />
            Low Stock
          </Badge>
        ) : (
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" />
            Healthy
          </Badge>
        ),
    },
  ];

  const warehouses = warehousesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock Overview"
        description="Live per-warehouse stock availability: physical quantity, active reservations, damaged quarantine, in-transit transfers, and WAC value."
        actions={
          hasAnyPerm(hasPermission, ['inventory.approve', 'inventory.write']) ? (
            <Button type="button" variant="outline" onClick={handleReconcile} disabled={reconciling}>
              {reconciling ? 'Reconciling...' : 'Reconcile Ledger vs Balances'}
            </Button>
          ) : null
        }
      />

      <DataTable
        data={stockQuery.data?.data ?? []}
        columns={columns}
        isLoading={stockQuery.isLoading}
        isFetching={stockQuery.isFetching}
        isError={stockQuery.isError}
        errorMessage={stockQuery.error?.message}
        onRetry={() => void stockQuery.refetch()}
        onRefresh={() => void stockQuery.refetch()}
        searchPlaceholder="Search SKU, item, warehouse..."
        filterConfig={
          [
            {
              key: 'warehouseId',
              label: 'Warehouse',
              type: 'select',
              allLabel: 'All Warehouses',
              options: warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` })),
            },
            {
              key: 'lowStockOnly',
              label: 'Low Stock Only',
              type: 'boolean',
              allLabel: 'All Stock',
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename="revotek-warehouse-stock-overview"
        emptyTitle="No warehouse stock records yet"
        emptyDescription="Stock balances appear as soon as items receive opening stock or GRN receipts."
      />
    </div>
  );
}
