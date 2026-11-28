import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PAYMENT_MODES,
  recordCustomerPaymentSchema,
  recordSupplierPaymentSchema,
  type CommercialDocumentItem,
  type CustomerPaymentItem,
  type RecordCustomerPaymentInput,
  type RecordSupplierPaymentInput,
  type SupplierInvoiceItem,
  type SupplierPaymentItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

export function PaymentsPage({ mode }: { mode: 'customer' | 'supplier' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const custPayQuery = useQuery({
    queryKey: ['finance', 'customer-payments'],
    queryFn: () => apiGet<CustomerPaymentItem[]>('/finance/customer-payments'),
    enabled: mode === 'customer',
  });

  const supPayQuery = useQuery({
    queryKey: ['finance', 'supplier-payments'],
    queryFn: () => apiGet<SupplierPaymentItem[]>('/finance/supplier-payments'),
    enabled: mode === 'supplier',
  });

  const custInvoicesQuery = useQuery({
    queryKey: ['documents', 'invoices-open'],
    queryFn: () => apiGet<CommercialDocumentItem[]>('/documents?documentType=invoice&pageSize=100'),
    enabled: mode === 'customer',
  });

  const supInvoicesQuery = useQuery({
    queryKey: ['purchases', 'invoices-open'],
    queryFn: () => apiGet<SupplierInvoiceItem[]>('/purchases/invoices'),
    enabled: mode === 'supplier',
  });

  const openCustomerInvoices = React.useMemo(
    () =>
      (custInvoicesQuery.data?.data ?? []).filter(
        (d) => d.status === 'issued' || d.status === 'partially_paid',
      ),
    [custInvoicesQuery.data],
  );
  const openSupplierInvoices = React.useMemo(
    () => (supInvoicesQuery.data?.data ?? []).filter((i) => i.status !== 'paid'),
    [supInvoicesQuery.data],
  );

  const today = new Date().toISOString().slice(0, 10);

  const custForm = useForm<RecordCustomerPaymentInput>({
    resolver: zodResolver(recordCustomerPaymentSchema),
    defaultValues: { invoiceDocumentId: '', paymentDate: today, amount: 0, paymentMode: 'bank_transfer', referenceNo: '', notes: '' },
  });

  const supForm = useForm<RecordSupplierPaymentInput>({
    resolver: zodResolver(recordSupplierPaymentSchema),
    defaultValues: { supplierInvoiceId: '', paymentDate: today, amount: 0, paymentMode: 'bank_transfer', referenceNo: '', notes: '' },
  });

  const postCust = useMutation({
    mutationFn: (payload: RecordCustomerPaymentInput) => apiPost('/finance/customer-payments', payload),
    onSuccess: () => {
      toast.success('Customer receipt recorded');
      setOpen(false);
      custForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error('Payment failed', err.message),
  });

  const postSup = useMutation({
    mutationFn: (payload: RecordSupplierPaymentInput) => apiPost('/finance/supplier-payments', payload),
    onSuccess: () => {
      toast.success('Supplier payment recorded');
      setOpen(false);
      supForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    },
    onError: (err) => toast.error('Payment failed', err.message),
  });

  const custColumns: DataTableColumn<CustomerPaymentItem>[] = [
    { key: 'receiptNumber', header: 'Receipt #', exportValue: (r) => r.receiptNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.receiptNumber}</span> },
    { key: 'customerName', header: 'Customer', exportValue: (r) => r.customerName, render: (r) => r.customerName },
    { key: 'invoiceNumber', header: 'Invoice #', exportValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
    { key: 'paymentDate', header: 'Date', exportValue: (r) => r.paymentDate, render: (r) => <span className="font-mono text-xs">{r.paymentDate}</span> },
    { key: 'paymentMode', header: 'Mode', exportValue: (r) => r.paymentMode, render: (r) => <Badge variant="outline">{r.paymentMode.replace('_', ' ').toUpperCase()}</Badge> },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.amount).toLocaleString('en-IN')}</span> },
  ];

  const supColumns: DataTableColumn<SupplierPaymentItem>[] = [
    { key: 'voucherNumber', header: 'Voucher #', exportValue: (r) => r.voucherNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.voucherNumber}</span> },
    { key: 'supplierName', header: 'Supplier', exportValue: (r) => r.supplierName, render: (r) => r.supplierName },
    { key: 'invoiceNumber', header: 'Supplier Inv #', exportValue: (r) => r.invoiceNumber, render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
    { key: 'paymentDate', header: 'Date', exportValue: (r) => r.paymentDate, render: (r) => <span className="font-mono text-xs">{r.paymentDate}</span> },
    { key: 'paymentMode', header: 'Mode', exportValue: (r) => r.paymentMode, render: (r) => <Badge variant="outline">{r.paymentMode.replace('_', ' ').toUpperCase()}</Badge> },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.amount).toLocaleString('en-IN')}</span> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'customer' ? 'Customer Payments' : 'Supplier Payments'}
        description={
          mode === 'customer'
            ? 'Record customer invoice receipts with automatic balance settlement and overpayment checks.'
            : 'Record vendor invoice payouts and update accounts payable balances.'
        }
        actions={
          hasPermission('expenses.approve') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'customer' ? 'Record Receipt' : 'Record Vendor Payment'}
            </Button>
          ) : null
        }
      />

      {mode === 'customer' ? (
        <DataTable
          data={custPayQuery.data?.data ?? []}
          columns={custColumns}
          isLoading={custPayQuery.isLoading}
          isError={custPayQuery.isError}
          errorMessage={custPayQuery.error?.message}
          onRetry={() => void custPayQuery.refetch()}
          onRefresh={() => void custPayQuery.refetch()}
          exportFilename="revotek-customer-payments"
          emptyTitle="No customer receipts recorded"
        />
      ) : (
        <DataTable
          data={supPayQuery.data?.data ?? []}
          columns={supColumns}
          isLoading={supPayQuery.isLoading}
          isError={supPayQuery.isError}
          errorMessage={supPayQuery.error?.message}
          onRetry={() => void supPayQuery.refetch()}
          onRefresh={() => void supPayQuery.refetch()}
          exportFilename="revotek-supplier-payments"
          emptyTitle="No supplier payments recorded"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === 'customer' ? 'Record Customer Payment' : 'Record Supplier Payment'}</DialogTitle>
            <DialogDescription>Invoice status automatically settles to Partially Paid or Paid.</DialogDescription>
          </DialogHeader>
          {mode === 'customer' ? (
            <form className="space-y-4" onSubmit={custForm.handleSubmit((data) => postCust.mutate(data))}>
              <SelectField
                control={custForm.control}
                name="invoiceDocumentId"
                label="Open Customer Invoice"
                required
                options={openCustomerInvoices.map((inv) => ({
                  value: inv.id,
                  label: `${inv.documentNumber} - ${inv.customerName} (Due: ₹${(Number(inv.totalAmount) - Number(inv.paidAmount)).toFixed(2)})`,
                }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={custForm.control} name="paymentDate" label="Payment Date" required />
                <TextInputField control={custForm.control} name="amount" label="Amount (INR)" type="number" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={custForm.control}
                  name="paymentMode"
                  label="Payment Mode"
                  required
                  options={PAYMENT_MODES.map((m) => ({ value: m, label: m.replace('_', ' ').toUpperCase() }))}
                />
                <TextInputField control={custForm.control} name="referenceNo" label="UTR / Cheque #" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={postCust.isPending}>Post Receipt</Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={supForm.handleSubmit((data) => postSup.mutate(data))}>
              <SelectField
                control={supForm.control}
                name="supplierInvoiceId"
                label="Open Supplier Invoice"
                required
                options={openSupplierInvoices.map((inv) => ({
                  value: inv.id,
                  label: `${inv.invoiceNumber} - ${inv.supplierName} (Due: ₹${(Number(inv.totalAmount) - Number(inv.paidAmount)).toFixed(2)})`,
                }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={supForm.control} name="paymentDate" label="Payment Date" required />
                <TextInputField control={supForm.control} name="amount" label="Amount (INR)" type="number" required />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  control={supForm.control}
                  name="paymentMode"
                  label="Payment Mode"
                  required
                  options={PAYMENT_MODES.map((m) => ({ value: m, label: m.replace('_', ' ').toUpperCase() }))}
                />
                <TextInputField control={supForm.control} name="referenceNo" label="UTR / Cheque #" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={postSup.isPending}>Post Payout</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
