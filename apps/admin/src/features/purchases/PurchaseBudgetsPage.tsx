import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseBudgetSchema,
  type CreatePurchaseBudgetInput,
  type DepartmentItem,
  type PurchaseBudgetRecord,
} from '@revotek/shared';
import { AlertTriangle, CheckCircle2, IndianRupee, Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { formatInr, formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './purchase-helpers';

export function PurchaseBudgetsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [openCreate, setOpenCreate] = React.useState(false);

  const budgetsQuery = useQuery({
    queryKey: ['purchases', 'budgets'],
    queryFn: () => apiGet<PurchaseBudgetRecord[]>('/purchases/budgets'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments-bud'],
    enabled: openCreate,
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const departments = departmentsQuery.data?.data ?? [];

  const form = useForm<CreatePurchaseBudgetInput>({
    resolver: zodResolver(createPurchaseBudgetSchema) as unknown as Resolver<CreatePurchaseBudgetInput>,
    defaultValues: {
      financialYear: '2026-27',
      departmentId: null,
      projectCode: '',
      projectName: '',
      budgetCategory: 'Elevator Spares & Materials',
      allocatedAmount: 500000,
      notes: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreatePurchaseBudgetInput) => apiPost('/purchases/budgets', payload),
    onSuccess: () => {
      toast.success('Purchase budget created');
      setOpenCreate(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'budgets'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' }) =>
      apiPost(`/purchases/budgets/${id}/decision`, { decision }),
    onSuccess: () => {
      toast.success('Budget status updated');
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'budgets'] });
    },
    onError: (err) => toast.error('Decision failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.budget.manage']);

  const columns: DataTableColumn<PurchaseBudgetRecord>[] = [
    { key: 'budgetNumber', header: 'Budget #', exportValue: (r) => r.budgetNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.budgetNumber}</span> },
    { key: 'scope', header: 'FY / Department / Project', exportValue: (r) => `${r.financialYear} ${r.departmentName ?? r.projectName ?? ''}`, render: (r) => <div><p className="font-medium">{r.departmentName || r.projectName || 'General'}</p><p className="text-xs text-muted-foreground">FY {r.financialYear} • {r.budgetCategory}</p></div> },
    { key: 'allocatedAmount', header: 'Allocated', exportValue: (r) => r.allocatedAmount, render: (r) => <span className="font-mono text-xs font-semibold">{formatInr(r.allocatedAmount)}</span> },
    { key: 'committedActual', header: 'Committed / Actual', exportValue: (r) => `${r.committedAmount} / ${r.actualAmount}`, render: (r) => <span className="font-mono text-xs">PO: {formatInr(r.committedAmount)} | Inv: {formatInr(r.actualAmount)}</span> },
    { key: 'remainingAmount', header: 'Remaining', exportValue: (r) => r.remainingAmount, render: (r) => <span className={`font-mono text-xs font-semibold ${r.remainingAmount < 0 ? 'text-destructive' : 'text-emerald-700'}`}>{formatInr(r.remainingAmount)}</span> },
    { key: 'utilizationPercent', header: 'Utilization', exportValue: (r) => `${r.utilizationPercent}%`, render: (r) => <div className="flex items-center gap-1.5"><span className="font-mono text-xs font-semibold">{r.utilizationPercent}%</span>{r.alertLevel !== 'ok' && <Badge variant={statusBadgeVariant(r.alertLevel)} className="gap-1 text-[10px]"><AlertTriangle className="h-3 w-3" />{r.alertLevel === 'exceeded_100' ? 'EXCEEDED' : r.alertLevel === 'critical_90' ? '90%+' : '75%+'}</Badge>}</div> },
    { key: 'status', header: 'Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchase Budgets"
        description="Track department and elevator project purchasing budgets with real committed POs, billed actuals, and 75%/90%/100% threshold alerts."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpenCreate(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Allocate Budget
            </Button>
          ) : null
        }
      />

      <DataTable
        data={budgetsQuery.data?.data ?? []}
        columns={columns}
        isLoading={budgetsQuery.isLoading}
        isError={budgetsQuery.isError}
        errorMessage={budgetsQuery.error?.message}
        onRetry={() => void budgetsQuery.refetch()}
        onRefresh={() => void budgetsQuery.refetch()}
        rowActions={[
          {
            label: 'Approve Budget',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'approved' }),
            disabled: (r) => !(canManage && r.status === 'pending_approval'),
          },
          {
            label: 'Reject Budget',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'rejected' }),
            disabled: (r) => !(canManage && r.status === 'pending_approval'),
          },
        ]}
        exportFilename="revotek-purchase-budgets"
        emptyTitle="No purchase budgets allocated yet"
        emptyDescription="Create department or project-wise purchasing budgets to monitor committed & actual spend."
      />

      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><IndianRupee className="h-4 w-4" /> Allocate Purchase Budget</DialogTitle>
            <DialogDescription>Committed POs and supplier invoices avoid double-counting automatically.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({ ...data, departmentId: data.departmentId || null }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="financialYear" label="Financial Year" required />
              <SelectField
                control={form.control}
                name="departmentId"
                label="Department (Optional)"
                options={departments.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="projectCode" label="Project Code (Optional)" />
              <TextInputField control={form.control} name="projectName" label="Project Name (Optional)" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="budgetCategory" label="Budget Category" required />
              <TextInputField control={form.control} name="allocatedAmount" label="Allocated Amount (INR)" type="number" required />
            </div>
            <TextInputField control={form.control} name="notes" label="Notes" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpenCreate(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Submit Budget
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
