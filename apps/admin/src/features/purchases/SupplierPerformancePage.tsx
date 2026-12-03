import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSupplierEvaluationSchema,
  type CreateSupplierEvaluationInput,
  type SupplierPerformanceRecord,
} from '@revotek/shared';
import { Star } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatInr, hasAnyPerm } from './purchase-helpers';

type SupplierPerformanceRow = SupplierPerformanceRecord & { id: string };

export function SupplierPerformancePage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [evaluating, setEvaluating] = React.useState<SupplierPerformanceRow | null>(null);

  const perfQuery = useQuery({
    queryKey: ['purchases', 'supplier-performance'],
    queryFn: () => apiGet<SupplierPerformanceRecord[]>('/purchases/supplier-performance'),
  });

  const rows: SupplierPerformanceRow[] = React.useMemo(
    () => (perfQuery.data?.data ?? []).map((r) => ({ ...r, id: r.supplierId })),
    [perfQuery.data?.data],
  );

  const form = useForm<CreateSupplierEvaluationInput>({
    resolver: zodResolver(createSupplierEvaluationSchema) as unknown as Resolver<CreateSupplierEvaluationInput>,
    defaultValues: {
      supplierId: '',
      evaluationDate: new Date().toISOString().slice(0, 10),
      qualityScore: 4,
      deliveryScore: 4,
      pricingScore: 4,
      communicationScore: 4,
      supportScore: 4,
      remarks: '',
    },
  });

  const evalMutation = useMutation({
    mutationFn: (payload: CreateSupplierEvaluationInput) =>
      apiPost('/purchases/supplier-performance/evaluations', payload),
    onSuccess: () => {
      toast.success('Supplier evaluation saved');
      setEvaluating(null);
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Evaluation failed', err.message),
  });

  const canEvaluate = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.supplier.select']);

  const columns: DataTableColumn<SupplierPerformanceRow>[] = [
    { key: 'supplierCode', header: 'Code', exportValue: (r) => r.supplierCode, render: (r) => <span className="font-mono text-xs font-semibold">{r.supplierCode}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => <div><p className="font-medium">{r.supplierName}</p><p className="text-xs text-muted-foreground">{r.supplierCategory || 'General Vendor'}</p></div> },
    { key: 'orders', header: 'Orders (Open)', exportValue: (r) => r.totalOrders, render: (r) => <span className="font-mono text-xs">{r.totalOrders} ({r.pendingOrders} open)</span> },
    { key: 'totalPurchaseValue', header: 'Total Spend', exportValue: (r) => r.totalPurchaseValue, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.totalPurchaseValue)}</span> },
    { key: 'onTimeDeliveryPercent', header: 'On-Time %', exportValue: (r) => r.onTimeDeliveryPercent ?? 'N/A', render: (r) => <span className="font-mono text-xs">{r.onTimeDeliveryPercent !== null ? `${r.onTimeDeliveryPercent}% (${r.delayedDeliveries} late)` : 'N/A'}</span> },
    { key: 'rejectedMaterialPercent', header: 'Rej / Ret %', exportValue: (r) => `${r.rejectedMaterialPercent ?? 'N/A'} / ${r.returnPercent ?? 'N/A'}`, render: (r) => <span className="font-mono text-xs">Rej: {r.rejectedMaterialPercent !== null ? `${r.rejectedMaterialPercent}%` : 'N/A'} • Ret: {r.returnPercent !== null ? `${r.returnPercent}%` : 'N/A'}</span> },
    { key: 'outstandingPayables', header: 'Finance Payables', exportValue: (r) => r.outstandingPayables, render: (r) => <span className="font-mono text-xs">{formatInr(r.outstandingPayables)}</span> },
    { key: 'manualRating', header: 'Score', exportValue: (r) => r.manualRating ?? 'Unrated', render: (r) => r.manualRating !== null ? <Badge variant="success" className="gap-1"><Star className="h-3 w-3" /> {r.manualRating}/5</Badge> : <Badge variant="outline">Unrated</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supplier Performance"
        description="Data-driven vendor scorecard computed from PO commitments, GRN delivery timeliness, QA rejection rates, returns, and Finance payables."
      />

      <DataTable
        data={rows}
        columns={columns}
        isLoading={perfQuery.isLoading}
        isError={perfQuery.isError}
        errorMessage={perfQuery.error?.message}
        onRetry={() => void perfQuery.refetch()}
        onRefresh={() => void perfQuery.refetch()}
        rowActions={[
          {
            label: 'Evaluate Supplier',
            onClick: (r) => {
              setEvaluating(r);
              form.reset({
                supplierId: r.supplierId,
                evaluationDate: new Date().toISOString().slice(0, 10),
                qualityScore: 4,
                deliveryScore: 4,
                pricingScore: 4,
                communicationScore: 4,
                supportScore: 4,
                remarks: '',
              });
            },
            disabled: () => !canEvaluate,
          },
        ]}
        exportFilename="revotek-supplier-performance"
        emptyTitle="No supplier metrics available"
        emptyDescription="Supplier performance populates as suppliers receive POs, GRNs, and formal evaluations."
      />

      <Dialog open={Boolean(evaluating)} onOpenChange={(o) => !o && setEvaluating(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Evaluate {evaluating?.supplierName}</DialogTitle>
            <DialogDescription>Rate 1 (Poor) to 5 (Excellent) across key vendor dimensions.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((d) => evalMutation.mutate(d))}>
            <TextInputField control={form.control} name="evaluationDate" label="Evaluation Date" type="date" required />
            <div className="grid gap-3 sm:grid-cols-3">
              <TextInputField control={form.control} name="qualityScore" label="Product Quality (1-5)" type="number" required />
              <TextInputField control={form.control} name="deliveryScore" label="Delivery SLA (1-5)" type="number" required />
              <TextInputField control={form.control} name="pricingScore" label="Pricing (1-5)" type="number" required />
              <TextInputField control={form.control} name="communicationScore" label="Communication (1-5)" type="number" required />
              <TextInputField control={form.control} name="supportScore" label="After-Sales (1-5)" type="number" required />
            </div>
            <TextInputField control={form.control} name="remarks" label="Evaluation Remarks" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEvaluating(null)}>Cancel</Button>
              <Button type="submit" disabled={evalMutation.isPending}>Submit Evaluation</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
