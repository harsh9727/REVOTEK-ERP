import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createSalesInvoiceSchema,
  SALES_INVOICE_TYPES,
  type AmcContractItem,
  type CreateSalesInvoiceInput,
  type CustomerItem,
  type SalesInvoiceSummaryItem,
} from '@revotek/shared';
import { Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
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
import { apiGet, apiGetBlob, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  financeStatusBadgeVariant,
  formatInr,
  formatStatusLabel,
  hasAnyPerm,
} from './finance-helpers';

export function SalesInvoicesPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [revisingId, setRevisingId] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<SalesInvoiceSummaryItem | null>(null);
  const [cancelling, setCancelling] = React.useState<SalesInvoiceSummaryItem | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');
  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: 25,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({ status: 'all' });

  const dateRange =
    typeof filterValues.dateRange === 'object' && filterValues.dateRange && 'from' in filterValues.dateRange
      ? (filterValues.dateRange as { from?: string; to?: string })
      : {};

  const invoicesQuery = useQuery({
    queryKey: ['finance', 'invoices', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<SalesInvoiceSummaryItem[]>(
        '/finance/invoices',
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
    queryKey: ['customers', 'invoice-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
    enabled: hasPermission('customers.read'),
  });
  const amcQuery = useQuery({
    queryKey: ['amc', 'contracts', 'invoice-lookup'],
    queryFn: () => apiGet<AmcContractItem[]>('/amc/contracts', { page: 1, pageSize: 100 }),
    enabled: hasPermission('amc.read'),
  });

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateSalesInvoiceInput>({
    resolver: zodResolver(createSalesInvoiceSchema) as unknown as Resolver<CreateSalesInvoiceInput>,
    defaultValues: {
      customerId: '',
      invoiceType: 'amc',
      issueDate: today,
      subject: '',
      isInterstate: false,
      items: [{ description: '', hsnSacCode: '9987', unitCode: 'NOS', quantity: 1, unitPrice: 0, discountPercent: 0, taxRatePercent: 18 }],
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const saveMutation = useMutation({
    mutationFn: (payload: CreateSalesInvoiceInput) =>
      revisingId ? apiPost(`/finance/invoices/${revisingId}/revise`, payload) : apiPost('/finance/invoices', payload),
    onSuccess: () => {
      toast.success(revisingId ? 'Revised sales invoice created' : 'GST Sales Invoice created');
      setOpen(false);
      setRevisingId(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Invoice save failed', err.message),
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'issued' | 'sent' }) =>
      apiPatch(`/finance/invoices/${id}/transition`, { status }),
    onSuccess: () => {
      toast.success('Invoice status updated');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPatch(`/finance/invoices/${id}/cancel`, { reason }),
    onSuccess: () => {
      toast.success('Sales invoice cancelled');
      setCancelling(null);
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Cancellation failed', err.message),
  });

  const emailMutation = useMutation({
    mutationFn: (id: string) =>
      apiPost<{ emailSent: boolean; emailWarning: string | null; recipient: string | null }, Record<string, never>>(
        `/finance/invoices/${id}/email`,
        {},
      ),
    onSuccess: (res) => {
      const data = res.data;
      if (data.emailSent) toast.success(`Invoice emailed to ${data.recipient}`);
      else toast.error('Email not sent', data.emailWarning || 'SMTP unconfigured');
    },
    onError: (err) => toast.error('Email dispatch failed', err.message),
  });

  async function handleDownloadPdf(inv: SalesInvoiceSummaryItem) {
    try {
      const { blob, filename } = await apiGetBlob(`/finance/invoices/${inv.id}/pdf`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || `${inv.documentNumber}_Tax_Invoice.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('PDF generation failed', err instanceof Error ? err.message : 'Download error');
    }
  }

  function handleWhatsAppShare(inv: SalesInvoiceSummaryItem) {
    const msg = encodeURIComponent(
      `Revotek Elevators Tax Invoice ${inv.documentNumber}\nDate: ${inv.issueDate}\nTotal: ${formatInr(inv.totalAmount)}\nBalance Due: ${formatInr(inv.balanceDue)}`,
    );
    window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener,noreferrer');
  }

  const canManage = hasAnyPerm(hasPermission, ['finance.invoice.manage', 'invoices.approve']);

  const filterConfig: FilterFieldConfig[] = [
    {
      key: 'status',
      label: 'Invoice Status',
      type: 'select',
      options: [
        { value: 'all', label: 'All Statuses' },
        { value: 'draft', label: 'Draft' },
        { value: 'pending_approval', label: 'Pending Approval' },
        { value: 'issued', label: 'Issued' },
        { value: 'partially_paid', label: 'Partially Paid' },
        { value: 'paid', label: 'Paid' },
        { value: 'overdue', label: 'Overdue' },
        { value: 'cancelled', label: 'Cancelled' },
      ],
    },
    { key: 'dateRange', label: 'Invoice Date Range', type: 'date_range' },
  ];

  const columns: DataTableColumn<SalesInvoiceSummaryItem>[] = [
    {
      key: 'documentNumber',
      header: 'Invoice #',
      exportValue: (r) => r.documentNumber,
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold text-primary">{r.documentNumber}</span>
          <p className="text-[11px] text-muted-foreground">{formatStatusLabel(r.invoiceType)}</p>
        </div>
      ),
    },
    { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
    {
      key: 'issueDate',
      header: 'Issue / Due',
      exportValue: (r) => `${r.issueDate} / ${r.dueDate || '—'}`,
      render: (r) => (
        <span className="font-mono text-xs">
          {r.issueDate} <span className="text-muted-foreground">→ {r.dueDate || '—'}</span>
        </span>
      ),
    },
    {
      key: 'taxAmount',
      header: 'GST Breakup',
      exportValue: (r) => r.taxAmount,
      render: (r) => (
        <span className="font-mono text-xs">
          {Number(r.igstAmount) > 0
            ? `IGST: ${formatInr(r.igstAmount)}`
            : `CGST+SGST: ${formatInr(r.taxAmount)}`}
        </span>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Total / Balance',
      exportValue: (r) => r.totalAmount,
      render: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold">{formatInr(r.totalAmount)}</p>
          <p className="font-mono text-[11px] text-muted-foreground">Due: {formatInr(r.balanceDue)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => formatStatusLabel(r.status),
      render: (r) => <Badge variant={financeStatusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sales Invoices"
        description="GST-compliant Tax Invoices over commercial_documents with HSN/SAC lines, CGST/SGST vs IGST breakup, FY numbering, PDF, Email, and controlled revisions."
        actions={
          canManage ? (
            <Button
              type="button"
              onClick={() => {
                setRevisingId(null);
                form.reset({
                  customerId: '',
                  invoiceType: 'amc',
                  issueDate: today,
                  subject: '',
                  isInterstate: false,
                  items: [{ description: '', hsnSacCode: '9987', unitCode: 'NOS', quantity: 1, unitPrice: 0, discountPercent: 0, taxRatePercent: 18 }],
                });
                setOpen(true);
              }}
            >
              <Plus className="mr-1.5 h-4 w-4" /> Create Sales Invoice
            </Button>
          ) : null
        }
      />

      <DataTable
        data={invoicesQuery.data?.data ?? []}
        columns={columns}
        totalItems={invoicesQuery.data?.meta?.pagination?.totalItems}
        queryState={queryState}
        onQueryChange={(next) => setQueryState((prev) => ({ ...prev, ...next }))}
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        isLoading={invoicesQuery.isLoading}
        isError={invoicesQuery.isError}
        errorMessage={invoicesQuery.error?.message}
        onRetry={() => void invoicesQuery.refetch()}
        onRefresh={() => void invoicesQuery.refetch()}
        crudActions={{ onView: (r) => setViewing(r) }}
        rowActions={[
          { label: 'Download GST PDF', onClick: (r) => void handleDownloadPdf(r) },
          {
            label: 'Issue Invoice',
            disabled: (r) => !canManage || !['draft', 'pending_approval', 'approved'].includes(r.status),
            onClick: (r) => transitionMutation.mutate({ id: r.id, status: 'issued' }),
          },
          {
            label: 'Email Invoice',
            disabled: (r) => !canManage || r.status === 'cancelled',
            onClick: (r) => emailMutation.mutate(r.id),
          },
          { label: 'WhatsApp Share', onClick: (r) => handleWhatsAppShare(r) },
          {
            label: 'Create Revision',
            disabled: (r) => !canManage || ['paid', 'partially_paid', 'cancelled', 'revised'].includes(r.status),
            onClick: (r) => {
              setRevisingId(r.id);
              form.reset({
                customerId: r.customerId,
                invoiceType: (r.invoiceType as CreateSalesInvoiceInput['invoiceType']) || 'amc',
                issueDate: today,
                subject: `Revised: ${r.documentNumber}`,
                isInterstate: Number(r.igstAmount) > 0,
                items: [{ description: 'Revised line item', hsnSacCode: '9987', unitCode: 'NOS', quantity: 1, unitPrice: Number(r.subtotalAmount), discountPercent: 0, taxRatePercent: 18 }],
              });
              setOpen(true);
            },
          },
          {
            label: 'Cancel Invoice',
            destructive: true,
            disabled: (r) => !canManage || Number(r.totalAmount) - r.balanceDue > 0 || r.status === 'cancelled',
            onClick: (r) => {
              setCancelling(r);
              setCancelReason('');
            },
          },
        ]}
        exportFilename="revotek-sales-invoices"
        emptyTitle="No sales invoices found"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{revisingId ? 'Create Controlled Invoice Revision' : 'New GST Sales Invoice'}</DialogTitle>
            <DialogDescription>
              All line totals, GST (CGST/SGST vs IGST), and rounding are calculated and validated securely on the backend.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))}>
            <div className="grid gap-3 sm:grid-cols-3">
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                required
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  value: c.id,
                  label: `${c.customerCode} — ${c.companyName}`,
                }))}
              />
              <SelectField
                control={form.control}
                name="invoiceType"
                label="Invoice Type"
                options={SALES_INVOICE_TYPES.map((t) => ({ value: t, label: formatStatusLabel(t) }))}
              />
              <SelectField
                control={form.control}
                name="amcContractId"
                label="AMC Contract (Optional)"
                options={(amcQuery.data?.data ?? []).map((a) => ({ value: a.id, label: a.contractNumber }))}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <DatePickerField control={form.control} name="issueDate" label="Invoice Date" required />
              <DatePickerField control={form.control} name="dueDate" label="Due Date" />
              <TextInputField control={form.control} name="placeOfSupply" label="Place of Supply" placeholder="Gujarat" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextInputField control={form.control} name="subject" label="Invoice Subject" required />
              <TextInputField control={form.control} name="paymentTerms" label="Payment Terms" placeholder="Net 30 Days" />
            </div>
            <CheckboxField control={form.control} name="isInterstate" label="Inter-state Supply (Apply IGST instead of CGST + SGST)" />

            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Invoice Line Items</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ description: '', hsnSacCode: '9987', unitCode: 'NOS', quantity: 1, unitPrice: 0, discountPercent: 0, taxRatePercent: 18 })}
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> Add Line
                </Button>
              </div>
              {fields.map((field, index) => (
                <div key={field.id} className="grid gap-2 border-b pb-2 sm:grid-cols-12 last:border-b-0">
                  <div className="sm:col-span-4">
                    <TextInputField control={form.control} name={`items.${index}.description`} label="Description" required />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`items.${index}.hsnSacCode`} label="HSN/SAC" />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`items.${index}.quantity`} label="Qty" type="number" required />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`items.${index}.unitPrice`} label="Rate" type="number" required />
                  </div>
                  <div className="sm:col-span-1">
                    <TextInputField control={form.control} name={`items.${index}.taxRatePercent`} label="GST%" type="number" />
                  </div>
                  <div className="flex items-end pb-1 sm:col-span-1">
                    {fields.length > 1 && (
                      <Button type="button" size="icon" variant="ghost" onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? 'Saving...' : revisingId ? 'Create Revision' : 'Create Sales Invoice'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(cancelling)} onOpenChange={(o) => !o && setCancelling(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Sales Invoice {cancelling?.documentNumber}</DialogTitle>
            <DialogDescription>Invoice history is preserved. Provide a mandatory reason for cancellation.</DialogDescription>
          </DialogHeader>
          <textarea
            className="w-full rounded-md border bg-background p-2.5 text-sm"
            rows={3}
            placeholder="Cancellation reason..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCancelling(null)}>Close</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelReason.trim().length < 3 || cancelMutation.isPending}
              onClick={() => cancelling && cancelMutation.mutate({ id: cancelling.id, reason: cancelReason })}
            >
              Confirm Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `Tax Invoice ${viewing.documentNumber}` : 'Invoice'}
        subtitle={viewing ? `${viewing.customerName} • FY ${viewing.financialYear || '—'}` : undefined}
        badge={viewing ? <Badge variant={financeStatusBadgeVariant(viewing.status)}>{formatStatusLabel(viewing.status)}</Badge> : null}
        sections={
          viewing
            ? [
                {
                  title: 'Tax & Payment Summary',
                  fields: [
                    { label: 'Issue Date', value: viewing.issueDate },
                    { label: 'Due Date', value: viewing.dueDate || '—' },
                    { label: 'Taxable Subtotal', value: formatInr(viewing.subtotalAmount) },
                    { label: 'CGST', value: formatInr(viewing.cgstAmount) },
                    { label: 'SGST', value: formatInr(viewing.sgstAmount) },
                    { label: 'IGST', value: formatInr(viewing.igstAmount) },
                    { label: 'Grand Total', value: formatInr(viewing.totalAmount) },
                    { label: 'Balance Due', value: formatInr(viewing.balanceDue) },
                  ],
                },
              ]
            : []
        }
      />
    </div>
  );
}
