import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createIncomeSchema,
  INCOME_CATEGORIES,
  INCOME_STATUSES,
  PAYMENT_MODES,
  type AmcContractItem,
  type CreateIncomeInput,
  type CustomerItem,
  type FinanceIncomeItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import {
  CheckboxField,
  DatePickerField,
  FileUploadField,
  SelectField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinaryWithProgress } from '@/lib/media/cloudinary-upload';
import {
  financeStatusBadgeVariant,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
} from './finance-helpers';

export function FinanceIncomePage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<FinanceIncomeItem | null>(null);
  const [viewing, setViewing] = React.useState<FinanceIncomeItem | null>(null);
  const [cancelling, setCancelling] = React.useState<FinanceIncomeItem | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');
  const [incomeFileName, setIncomeFileName] = React.useState('');
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    sortBy: 'incomeDate',
    sortOrder: 'desc',
    status: 'all',
    fromDate: '',
    toDate: '',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    status: 'all',
  });

  const dateRange =
    typeof filterValues.dateRange === 'object' && filterValues.dateRange && 'from' in filterValues.dateRange
      ? (filterValues.dateRange as { from?: string; to?: string })
      : {};

  const incomeQuery = useQuery({
    queryKey: ['finance', 'income', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<FinanceIncomeItem[]>(
        '/finance/income',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : queryState.status !== 'all'
                ? queryState.status
                : undefined,
          fromDate: dateRange.from || undefined,
          toDate: dateRange.to || undefined,
        },
        { signal },
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'finance-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
    enabled: hasPermission('customers.read'),
  });
  const amcQuery = useQuery({
    queryKey: ['amc', 'contracts', 'finance-income-lookup'],
    queryFn: () => apiGet<AmcContractItem[]>('/amc/contracts', { page: 1, pageSize: 100 }),
    enabled: hasPermission('amc.read'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateIncomeInput>({
    resolver: zodResolver(createIncomeSchema) as unknown as Resolver<CreateIncomeInput>,
    defaultValues: {
      category: 'service_charges',
      incomeDate: today,
      amount: 0,
      discountAmount: 0,
      gstRatePercent: 18,
      isInterstate: false,
      paymentMode: 'bank_transfer',
      description: '',
      submitForApproval: false,
    },
  });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateIncomeInput) =>
      editing ? apiPatch(`/finance/income/${editing.id}`, payload) : apiPost('/finance/income', payload),
    onSuccess: () => {
      toast.success(editing ? 'Income draft updated' : 'Income entry recorded');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Failed to save income', err.message),
  });

  const submitMutation = useMutation({
    mutationFn: (id: string) => apiPatch(`/finance/income/${id}/submit`, {}),
    onSuccess: () => {
      toast.success('Submitted for finance approval');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Submission failed', err.message),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approved' | 'rejected' | 'fully_received' }) =>
      apiPatch(`/finance/income/${id}/decision`, { decision }),
    onSuccess: () => {
      toast.success('Income decision recorded');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPatch(`/finance/income/${id}/cancel`, { reason }),
    onSuccess: () => {
      toast.success('Income entry cancelled');
      setCancelling(null);
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Cancellation failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.income.manage', 'expenses.approve']);
  const canApprove = hasAnyPerm(hasPermission, ['finance.approval.decide', 'expenses.approve']);

  const filterConfig: FilterFieldConfig[] = [
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      options: [
        { value: 'all', label: 'All Statuses' },
        ...INCOME_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
      ],
    },
    { key: 'dateRange', label: 'Income Date Range', type: 'date_range' },
  ];

  const columns: DataTableColumn<FinanceIncomeItem>[] = [
    {
      key: 'incomeNumber',
      header: 'Income #',
      sortable: true,
      exportValue: (r) => r.incomeNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.incomeNumber}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      exportValue: (r) => formatStatusLabel(r.category),
      render: (r) => (
        <div>
          <p className="font-medium">{formatStatusLabel(r.category)}</p>
          <p className="text-xs text-muted-foreground">{r.subcategory || r.description}</p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer / Ref',
      exportValue: (r) => r.customerName ?? r.amcContractNumber ?? r.projectCode ?? '—',
      render: (r) => (
        <span className="text-xs">
          {r.customerName || 'Direct'} {r.amcContractNumber ? `• ${r.amcContractNumber}` : ''}
        </span>
      ),
    },
    {
      key: 'incomeDate',
      header: 'Date',
      sortable: true,
      exportValue: (r) => r.incomeDate,
      render: (r) => <span className="font-mono text-xs">{r.incomeDate}</span>,
    },
    {
      key: 'totalAmount',
      header: 'Total (Incl. GST)',
      exportValue: (r) => r.totalAmount,
      render: (r) => (
        <div>
          <span className="font-mono font-semibold">{formatInr(r.totalAmount)}</span>
          <p className="text-[11px] text-muted-foreground">GST: {formatInr(r.gstAmount)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => (
        <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Income Management"
        description="Track direct and non-invoice elevator revenue streams with GST split, customer/AMC/project references, approval workflow, and duplicate invoice protection."
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null);
                form.reset({
                  category: 'service_charges',
                  incomeDate: today,
                  amount: 0,
                  discountAmount: 0,
                  gstRatePercent: 18,
                  isInterstate: false,
                  paymentMode: 'bank_transfer',
                  description: '',
                  submitForApproval: false,
                });
                setOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Record Income
            </Button>
          ) : null
        }
      />

      <DataTable
        data={incomeQuery.data?.data ?? []}
        columns={columns}
        totalItems={incomeQuery.data?.meta?.pagination?.totalItems}
        queryState={queryState}
        onQueryChange={(next) => setQueryState((prev) => ({ ...prev, ...next }))}
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        isLoading={incomeQuery.isLoading}
        isError={incomeQuery.isError}
        errorMessage={incomeQuery.error?.message}
        onRetry={() => void incomeQuery.refetch()}
        onRefresh={() => void incomeQuery.refetch()}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              category: r.category,
              subcategory: r.subcategory ?? '',
              incomeDate: r.incomeDate,
              customerId: r.customerId ?? undefined,
              projectCode: r.projectCode ?? '',
              amount: Number(r.amount),
              discountAmount: Number(r.discountAmount),
              gstRatePercent: Number(r.taxableAmount) > 0 ? Math.round((Number(r.gstAmount) / Number(r.taxableAmount)) * 100) : 0,
              isInterstate: false,
              paymentMode: r.paymentMode,
              transactionRef: r.transactionRef ?? '',
              description: r.description,
              submitForApproval: false,
            });
            setOpen(true);
          },
          canEdit: (r) => canManage && r.status === 'draft',
          editTooltip: (r) =>
            r.status === 'draft' ? 'Edit Draft Income' : 'Only draft income entries can be edited',
        }}
        rowActions={[
          {
            label: 'Submit for Approval',
            onClick: (r) => submitMutation.mutate(r.id),
            disabled: (r) => !canManage || r.status !== 'draft',
          },
          {
            label: 'Approve',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'approved' }),
            disabled: (r) => !canApprove || r.status !== 'pending_approval',
          },
          {
            label: 'Mark Fully Received',
            onClick: (r) => decideMutation.mutate({ id: r.id, decision: 'fully_received' }),
            disabled: (r) => !canApprove || !['approved', 'partially_received'].includes(r.status),
          },
          {
            label: 'Cancel Income',
            onClick: (r) => {
              setCancelling(r);
              setCancelReason('');
            },
            disabled: (r) => !canManage || ['cancelled', 'fully_received'].includes(r.status),
          },
        ]}
        exportFilename="revotek-finance-income"
        emptyTitle="No non-invoice income entries yet"
        emptyDescription="Record service charges, emergency breakdown fees, or miscellaneous non-invoice income here."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.incomeNumber}` : 'Record Direct Income'}</DialogTitle>
            <DialogDescription>
              Use Income Management strictly for non-invoice direct revenue to avoid double-counting Sales Invoices.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="category"
                label="Income Category"
                required
                options={INCOME_CATEGORIES.map((c) => ({ value: c, label: formatStatusLabel(c) }))}
              />
              <TextInputField control={form.control} name="subcategory" label="Subcategory (Optional)" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <DatePickerField control={form.control} name="incomeDate" label="Income Date" required />
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer (Optional)"
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  value: c.id,
                  label: `${c.customerCode} — ${c.companyName}`,
                }))}
              />
              <SelectField
                control={form.control}
                name="amcContractId"
                label="AMC Contract (Optional)"
                options={(amcQuery.data?.data ?? []).map((a) => ({
                  value: a.id,
                  label: a.contractNumber,
                }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-4">
              <TextInputField control={form.control} name="amount" label="Base Amount (INR)" type="number" required />
              <TextInputField control={form.control} name="discountAmount" label="Discount (INR)" type="number" />
              <TextInputField control={form.control} name="gstRatePercent" label="GST Rate %" type="number" />
              <TextInputField control={form.control} name="projectCode" label="Project Ref" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="paymentMode"
                label="Payment Mode"
                options={PAYMENT_MODES.map((m) => ({ value: m, label: formatStatusLabel(m) }))}
              />
              <TextInputField control={form.control} name="transactionRef" label="Transaction / UTR Ref" />
            </div>
            <TextInputField control={form.control} name="description" label="Description" required />
            <FileUploadField
              id="income-doc-upload"
              label="Supporting Document / Receipt"
              selectedFilename={incomeFileName}
              onFileSelect={(file) => {
                if (!file) {
                  setIncomeFileName('');
                  form.setValue('attachmentMediaId', undefined);
                  return;
                }
                setIncomeFileName(file.name);
                void uploadFileViaSignedCloudinaryWithProgress({
                  file,
                  category: 'finance_document',
                  relatedEntityType: 'finance_income',
                  relatedEntityId: editing?.id ?? '00000000-0000-4000-8000-000000000000',
                })
                  .then((asset) => form.setValue('attachmentMediaId', asset.id))
                  .catch((err) => toast.error('Attachment upload failed', err instanceof Error ? err.message : 'Upload failed'));
              }}
            />
            <div className="flex flex-wrap gap-6">
              <CheckboxField control={form.control} name="isInterstate" label="Inter-state Supply (IGST)" />
              {!editing && (
                <CheckboxField control={form.control} name="submitForApproval" label="Submit Immediately for Approval" />
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : editing ? 'Save Draft' : 'Create Income'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(cancelling)} onOpenChange={(o) => !o && setCancelling(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Income {cancelling?.incomeNumber}</DialogTitle>
            <DialogDescription>Provide an audit reason for cancelling this income entry.</DialogDescription>
          </DialogHeader>
          <textarea
            className="w-full rounded-md border bg-background p-2.5 text-sm"
            rows={3}
            placeholder="Reason for cancellation (required)"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCancelling(null)}>
              Close
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
              onClick={() => cancelling && cancelMutation.mutate({ id: cancelling.id, reason: cancelReason })}
            >
              Confirm Cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Income ${viewing.incomeNumber}` : 'Income Details'}
        subtitle={viewing ? `${formatStatusLabel(viewing.category)} • ${formatStatusLabel(viewing.status)}` : undefined}
        sections={
          viewing
            ? [
                {
                  title: 'Financial Summary',
                  fields: [
                    { label: 'Income #', value: viewing.incomeNumber },
                    { label: 'Date', value: viewing.incomeDate },
                    { label: 'Base Amount', value: formatInr(viewing.amount) },
                    { label: 'Discount', value: formatInr(viewing.discountAmount) },
                    { label: 'Taxable Amount', value: formatInr(viewing.taxableAmount) },
                    { label: 'GST', value: formatInr(viewing.gstAmount) },
                    { label: 'Total Amount', value: formatInr(viewing.totalAmount) },
                    { label: 'Payment Mode', value: formatStatusLabel(viewing.paymentMode) },
                  ],
                },
                {
                  title: 'References',
                  fields: [
                    { label: 'Customer', value: viewing.customerName || 'Direct / Walk-in' },
                    { label: 'AMC Contract', value: viewing.amcContractNumber || '—' },
                    { label: 'Project Code', value: viewing.projectCode || '—' },
                    { label: 'Transaction Ref', value: viewing.transactionRef || '—' },
                    { label: 'Description', value: viewing.description, span: 2 },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
