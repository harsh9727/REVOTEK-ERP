import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRfqSchema,
  type CreateRfqInput,
  type InventoryItemRecord,
  type PurchaseRequestItem,
  type PurchaseRfqRecord,
  type SupplierItem,
} from '@revotek/shared';
import { CheckCircle2, Mail, Plus, Trash2 } from 'lucide-react';
import { type Resolver, useFieldArray, useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { formatStatusLabel, hasAnyPerm, statusBadgeVariant } from './purchase-helpers';

export function PurchaseRfqsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [viewing, setViewing] = React.useState<PurchaseRfqRecord | null>(null);
  const [selectedSuppliers, setSelectedSuppliers] = React.useState<string[]>([]);

  const rfqQuery = useQuery({
    queryKey: ['purchases', 'rfqs'],
    queryFn: () => apiGet<PurchaseRfqRecord[]>('/purchases/rfqs'),
  });
  const prQuery = useQuery({
    queryKey: ['purchases', 'prs-rfq'],
    enabled: open,
    queryFn: () => apiGet<PurchaseRequestItem[]>('/purchases/requests'),
  });
  const supQuery = useQuery({
    queryKey: ['purchases', 'suppliers-rfq'],
    enabled: open,
    queryFn: () => apiGet<SupplierItem[]>('/purchases/suppliers'),
  });
  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items-rfq'],
    enabled: open,
    queryFn: () => apiGet<InventoryItemRecord[]>('/inventory/items'),
  });

  const suppliers = React.useMemo(
    () => (supQuery.data?.data ?? []).filter((s) => s.isActive),
    [supQuery.data],
  );
  const approvedPrs = React.useMemo(
    () => (prQuery.data?.data ?? []).filter((p) => p.status === 'approved' || p.status === 'partially_converted'),
    [prQuery.data],
  );
  const itemsList = React.useMemo(() => itemsQuery.data?.data ?? [], [itemsQuery.data]);

  const today = new Date().toISOString().slice(0, 10);
  const form = useForm<CreateRfqInput>({
    resolver: zodResolver(createRfqSchema) as unknown as Resolver<CreateRfqInput>,
    defaultValues: {
      rfqDate: today,
      submissionDeadline: today,
      purchaseRequestId: null,
      deliveryLocation: 'Central Main Warehouse',
      paymentTerms: '30 Days Net',
      sendNow: false,
      supplierIds: [],
      items: [{ itemId: null, itemName: '', specification: '', quantity: 1, unitCode: 'NOS' }],
    },
  });

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });

  const createMutation = useMutation({
    mutationFn: (payload: CreateRfqInput) => apiPost('/purchases/rfqs', payload),
    onSuccess: () => {
      toast.success('RFQ created');
      setOpen(false);
      setSelectedSuppliers([]);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'rfqs'] });
    },
    onError: (err) => toast.error('Create failed', err.message),
  });

  const sendMutation = useMutation({
    mutationFn: (id: string) =>
      apiPost<{ rfqNumber: string; emailsDelivered: number; totalSuppliers: number; smtpConfigured: boolean }>(
        `/purchases/rfqs/${id}/send`,
        {},
      ),
    onSuccess: (res) => {
      const d = res.data;
      if (d.emailsDelivered > 0) {
        toast.success('RFQ Dispatched', `Emailed ${d.emailsDelivered}/${d.totalSuppliers} suppliers.`);
      } else {
        toast.info(
          'RFQ Marked Awaiting Response',
          d.smtpConfigured
            ? 'Suppliers have no email on file.'
            : 'SMTP not configured — download or share RFQ details directly.',
        );
      }
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'rfqs'] });
    },
    onError: (err) => toast.error('Send failed', err.message),
  });

  const closeMutation = useMutation({
    mutationFn: (id: string) => apiPost(`/purchases/rfqs/${id}/close`, {}),
    onSuccess: () => {
      toast.success('RFQ closed');
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'rfqs'] });
    },
    onError: (err) => toast.error('Close failed', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['purchases.approve', 'purchase.rfq.manage']);

  const columns: DataTableColumn<PurchaseRfqRecord>[] = [
    { key: 'rfqNumber', header: 'RFQ #', exportValue: (r) => r.rfqNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.rfqNumber}</span> },
    { key: 'prNumber', header: 'Linked PR', exportValue: (r) => r.prNumber ?? 'Direct', render: (r) => <span className="font-mono text-xs">{r.prNumber || 'Direct'}</span> },
    { key: 'rfqDate', header: 'Date / Deadline', exportValue: (r) => r.submissionDeadline, render: (r) => <span className="font-mono text-xs">{r.rfqDate} → {r.submissionDeadline}</span> },
    { key: 'suppliersCount', header: 'Invited Vendors', exportValue: (r) => r.suppliers.length, render: (r) => <Badge variant="outline">{r.suppliers.filter((s) => s.responseStatus === 'responded').length}/{r.suppliers.length} Responded</Badge> },
    { key: 'status', header: 'Status', exportValue: (r) => formatStatusLabel(r.status), render: (r) => <Badge variant={statusBadgeVariant(r.status)}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const toggleSupplier = (supId: string) => {
    const next = selectedSuppliers.includes(supId)
      ? selectedSuppliers.filter((x) => x !== supId)
      : [...selectedSuppliers, supId];
    setSelectedSuppliers(next);
    form.setValue('supplierIds', next);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="RFQ Management"
        description="Issue Requests for Quotation to multiple qualified suppliers, transmit via SMTP where configured, and track quotation responses."
        actions={
          canManage ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New RFQ
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rfqQuery.data?.data ?? []}
        columns={columns}
        isLoading={rfqQuery.isLoading}
        isError={rfqQuery.isError}
        errorMessage={rfqQuery.error?.message}
        onRetry={() => void rfqQuery.refetch()}
        onRefresh={() => void rfqQuery.refetch()}
        rowActions={[
          { label: 'View Vendors & Items', onClick: (r) => setViewing(r) },
          {
            label: 'Send RFQ',
            onClick: (r) => sendMutation.mutate(r.id),
            disabled: (r) => !(canManage && (r.status === 'draft' || r.status === 'awaiting_response')),
          },
          {
            label: 'Close RFQ',
            onClick: (r) => closeMutation.mutate(r.id),
            disabled: (r) => !(canManage && r.status !== 'closed' && r.status !== 'cancelled'),
          },
        ]}
        exportFilename="revotek-purchase-rfqs"
        emptyTitle="No RFQs created yet"
        emptyDescription="Create an RFQ from an approved Purchase Request or for competitive spares sourcing."
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Request for Quotation (RFQ)</DialogTitle>
            <DialogDescription>Select multiple suppliers and items to solicit competitive quotes.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({
                ...data,
                purchaseRequestId: data.purchaseRequestId || null,
                supplierIds: selectedSuppliers,
              }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="rfqDate" label="RFQ Date" type="date" required />
              <TextInputField control={form.control} name="submissionDeadline" label="Quote Deadline" type="date" required />
              <SelectField
                control={form.control}
                name="purchaseRequestId"
                label="Linked Approved PR (Optional)"
                options={approvedPrs.map((p) => ({ value: p.id, label: `${p.requestNumber} - ${p.notes.slice(0, 28)}` }))}
              />
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-xs font-semibold uppercase text-muted-foreground">Invite Suppliers ({selectedSuppliers.length} selected)</p>
              <div className="grid max-h-36 gap-2 overflow-y-auto sm:grid-cols-2">
                {suppliers.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded border p-2 text-xs hover:bg-muted/50">
                    <input
                      type="checkbox"
                      checked={selectedSuppliers.includes(s.id)}
                      onChange={() => toggleSupplier(s.id)}
                    />
                    <span className="font-medium">{s.name}</span>
                    <span className="text-muted-foreground">({s.email || 'No email'})</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase text-muted-foreground">Requested Items</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ itemId: null, itemName: '', specification: '', quantity: 1, unitCode: 'NOS' })}
                >
                  <Plus className="mr-1 h-3 w-3" /> Add Item
                </Button>
              </div>
              {fields.map((f, idx) => (
                <div key={f.id} className="grid items-end gap-2 sm:grid-cols-6">
                  <div className="sm:col-span-2">
                    <SelectField
                      control={form.control}
                      name={`items.${idx}.itemId`}
                      label="Catalog SKU (Optional)"
                      options={itemsList.map((i) => ({ value: i.id, label: `${i.sku} - ${i.name}` }))}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <TextInputField control={form.control} name={`items.${idx}.itemName`} label="Item Name" required />
                  </div>
                  <TextInputField control={form.control} name={`items.${idx}.quantity`} label="Qty" type="number" required />
                  <div>
                    <Button type="button" size="icon" variant="ghost" disabled={fields.length <= 1} onClick={() => remove(idx)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={form.control} name="deliveryLocation" label="Delivery Location" />
              <TextInputField control={form.control} name="paymentTerms" label="Payment Terms" />
            </div>
            <CheckboxField control={form.control} name="sendNow" label="Send RFQ Emails Upon Creation" />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>Create RFQ</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.rfqNumber} — RFQ Details` : 'RFQ'}
        sections={
          viewing
            ? [
                {
                  title: 'RFQ Header',
                  fields: [
                    { label: 'RFQ #', value: viewing.rfqNumber },
                    { label: 'Linked PR', value: viewing.prNumber || 'Direct' },
                    { label: 'Deadline', value: viewing.submissionDeadline },
                    { label: 'Delivery Location', value: viewing.deliveryLocation || '—' },
                    { label: 'Status', value: formatStatusLabel(viewing.status) },
                  ],
                },
                {
                  title: 'Invited Suppliers & Transmission Status',
                  fields: viewing.suppliers.map((s) => ({
                    label: s.supplierName,
                    value: `${s.responseStatus.toUpperCase()} | Email Sent: ${s.emailSent ? 'Yes' : 'No'} (${s.emailStatusMessage || 'Pending dispatch'})`,
                  })),
                },
                {
                  title: 'Requested Items',
                  fields: viewing.items.map((i) => ({
                    label: i.itemName,
                    value: `Qty: ${i.quantity} ${i.unitCode}`,
                  })),
                },
              ]
            : []
        }
      >
        {viewing && canManage ? (
          <div className="mt-4 flex gap-2 border-t pt-4">
            <Button type="button" size="sm" variant="outline" onClick={() => sendMutation.mutate(viewing.id)}>
              <Mail className="mr-1.5 h-4 w-4" /> Send / Re-send RFQ
            </Button>
            {viewing.status !== 'closed' && (
              <Button type="button" size="sm" onClick={() => closeMutation.mutate(viewing.id)}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Close RFQ
              </Button>
            )}
          </div>
        ) : null}
      </RecordDetailDialog>
    </div>
  );
}
