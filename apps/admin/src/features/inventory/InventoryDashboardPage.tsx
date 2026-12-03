import type * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { InventoryDashboardSummary } from '@revotek/shared';
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  Boxes,
  ClipboardCheck,
  IndianRupee,
  Lock,
  Package,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Wrench,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';
import { formatStatusLabel, INR_CURRENCY, statusBadgeVariant } from './inventory-helpers';

function KpiCard({
  title,
  value,
  subtitle,
  icon: Icon,
  to,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  to?: string;
}) {
  const inner = (
    <Card className="transition-shadow hover:shadow-md">
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="text-2xl font-bold tracking-tight">{value}</p>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
      </CardContent>
    </Card>
  );

  return to ? (
    <Link to={to} className="block focus:outline-none">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function InventoryDashboardPage() {
  const dashboardQuery = useQuery({
    queryKey: ['inventory', 'dashboard'],
    queryFn: ({ signal }) => apiGet<InventoryDashboardSummary>('/inventory/dashboard', undefined, { signal }),
  });

  if (dashboardQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Inventory Dashboard"
          description="Real-time elevator spares stock valuation, procurement receipts, and field dispatch KPIs."
        />
        <ErrorState
          message={dashboardQuery.error?.message || 'Unable to load inventory dashboard'}
          onRetry={() => void dashboardQuery.refetch()}
        />
      </div>
    );
  }

  const summary = dashboardQuery.data?.data;
  const k = summary?.kpis;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Dashboard"
        description="Real-time elevator spares valuation, warehouse balances, GRN verification queue, and field issue tracking."
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void dashboardQuery.refetch()}
            disabled={dashboardQuery.isFetching}
          >
            <RefreshCw className={`h-4 w-4 ${dashboardQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      {dashboardQuery.isLoading || !k ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              title="Total Active SKUs"
              value={k.totalItems}
              subtitle="Catalogued elevator spares & consumables"
              icon={Package}
              to="/inventory/items"
            />
            <KpiCard
              title="Total Physical Stock Qty"
              value={k.totalStockQuantity.toLocaleString('en-IN')}
              subtitle="Across all active warehouses"
              icon={Boxes}
              to="/inventory/stock"
            />
            <KpiCard
              title="Total Inventory Value"
              value={INR_CURRENCY.format(k.totalInventoryValue)}
              subtitle="Weighted Average Cost (WAC)"
              icon={IndianRupee}
              to="/inventory/stock"
            />
            <KpiCard
              title="Available Stock"
              value={k.availableStock.toLocaleString('en-IN')}
              subtitle="Physical minus active reservations"
              icon={PackageCheck}
              to="/inventory/stock"
            />
            <KpiCard
              title="Reserved Stock"
              value={k.reservedStock.toLocaleString('en-IN')}
              subtitle="Locked for sites & tasks"
              icon={Lock}
              to="/inventory/reservations"
            />
            <KpiCard
              title="Low Stock Items"
              value={k.lowStockItems}
              subtitle="At or below reorder threshold"
              icon={AlertTriangle}
              to="/inventory/low-stock"
            />
            <KpiCard
              title="Out of Stock Items"
              value={k.outOfStockItems}
              subtitle="Zero available stock across stores"
              icon={AlertOctagon}
              to="/inventory/low-stock"
            />
            <KpiCard
              title="Pending Purchase Requests"
              value={k.pendingPurchaseRequests}
              subtitle="Awaiting procurement approval"
              icon={ShoppingCart}
              to="/purchases/requests"
            />
            <KpiCard
              title="Pending GRN Verifications"
              value={k.pendingGrns}
              subtitle="Received challans awaiting QA"
              icon={ClipboardCheck}
              to="/inventory/grn"
            />
            <KpiCard
              title="Pending Material Issues"
              value={k.pendingMaterialIssues}
              subtitle="Requested or approved for dispatch"
              icon={Archive}
              to="/inventory/material-issues"
            />
            <KpiCard
              title="Pending Material Returns"
              value={k.pendingMaterialReturns}
              subtitle="Unused parts awaiting storekeeper check"
              icon={RotateCcw}
              to="/inventory/material-returns"
            />
            <KpiCard
              title="Damaged Quarantine Stock"
              value={k.damagedStock.toLocaleString('en-IN')}
              subtitle="Excluded from sellable stock"
              icon={AlertTriangle}
              to="/inventory/stock"
            />
            <KpiCard
              title="Tools Assigned to Technicians"
              value={k.toolsAssignedCount}
              subtitle="Reusable instruments checked out"
              icon={Wrench}
              to="/inventory/tools"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Warehouse Valuation</CardTitle>
                <CardDescription>Stock value held per store / warehouse location (INR)</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary?.warehouseStockValue ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="warehouseName" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="value" name="Value (INR)" fill="#0f2d56" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Monthly Purchase vs Consumption</CardTitle>
                <CardDescription>Last 6 months inward receipts vs field issue value (INR)</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary?.monthlyPurchaseVsConsumption ?? []}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="purchasedValue" name="Purchased" fill="#0f2d56" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="consumedValue" name="Consumed / Issued" fill="#ea580c" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Category Valuation Breakdown</CardTitle>
                <CardDescription>Inventory capital distribution across elevator categories</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {(summary?.categoryInventoryValue ?? []).slice(0, 8).map((cat) => (
                  <div key={cat.categoryName} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <div>
                      <span className="font-medium">{cat.categoryName}</span>
                      <span className="ml-2 text-xs text-muted-foreground">({cat.itemCount} SKUs)</span>
                    </div>
                    <span className="font-mono font-semibold">{INR_CURRENCY.format(cat.value)}</span>
                  </div>
                ))}
                {(summary?.categoryInventoryValue ?? []).length === 0 && (
                  <p className="text-sm text-muted-foreground">No stocked categories yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Top Consumed Elevator Parts</CardTitle>
                <CardDescription>Most frequently issued or consumed spares</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {(summary?.topUsedItems ?? []).map((item) => (
                  <div key={item.itemSku} className="flex items-center justify-between border-b pb-2 text-sm last:border-b-0">
                    <div>
                      <span className="font-mono text-xs font-semibold text-primary">{item.itemSku}</span>
                      <span className="ml-2 font-medium">{item.itemName}</span>
                    </div>
                    <Badge variant="outline">{item.consumedQty} units</Badge>
                  </div>
                ))}
                {(summary?.topUsedItems ?? []).length === 0 && (
                  <p className="text-sm text-muted-foreground">No material consumption recorded yet.</p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Recent Stock Movements</CardTitle>
              <CardDescription>Latest audit-logged additions, dispatches, transfers, and adjustments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-900 text-left text-xs uppercase text-white">
                      <th className="px-3 py-2">Movement #</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Item</th>
                      <th className="px-3 py-2">Warehouse</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2 text-right">Balance</th>
                      <th className="px-3 py-2">Reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(summary?.recentMovements ?? []).map((mov) => (
                      <tr key={mov.id} className="border-b last:border-b-0">
                        <td className="px-3 py-2 font-mono text-xs font-semibold">{mov.movementNumber}</td>
                        <td className="px-3 py-2">
                          <Badge variant={statusBadgeVariant(mov.movementType)}>
                            {formatStatusLabel(mov.movementType)}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <span className="font-mono text-xs">{mov.itemSku}</span> — {mov.itemName}
                        </td>
                        <td className="px-3 py-2">{mov.warehouseName}</td>
                        <td className="px-3 py-2 text-right font-mono">{mov.quantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{mov.balanceAfter}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{mov.referenceNo || '—'}</td>
                      </tr>
                    ))}
                    {(summary?.recentMovements ?? []).length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                          No stock movements recorded yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
