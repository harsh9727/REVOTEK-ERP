import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  COMMERCIAL_DOCUMENT_STATUSES,
  createCommercialDocumentSchema,
  type CommercialDocumentItem,
  type CommercialDocumentStatus,
  type CommercialDocumentType,
  type CreateCommercialDocumentInput,
  type CustomerItem,
} from '@revotek/shared';
import { FileDown, Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DocumentPreviewDialog } from '@/components/shared/DocumentPreviewDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type DataTableRowAction,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import {
  DatePickerField,
  SelectField,
  TextareaField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState, useRecordDownload } from '@/components/shared/useCrudHelpers';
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
import { Label } from '@/components/ui/label';
import { clientEnv } from '@/config/env';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const TYPE_META: Record<CommercialDocumentType, { title: string; description: string }> = {
  estimate: { title: 'Estimates', description: 'Elevator supply, installation & AMC quotations with GST calculations.' },
  contract: { title: 'Contracts', description: 'Signed elevator installation and modernization agreements.' },
  invoice: { title: 'Invoices', description: 'Tax invoices with backend approval and PDF generation.' },
  receipt: { title: 'Receipts', description: 'Payment acknowledgment receipts issued to customers.' },
  work_order: { title: 'Work Orders', description: 'Authorized installation and engineering work orders.' },
  service_report: { title: 'Service Reports', description: 'Field inspection, commissioning, and breakdown reports.' },
};

const STATUS_BADGE: Record<
  CommercialDocumentStatus,
  'secondary' | 'outline' | 'warning' | 'success' | 'destructive'
> = {
  draft: 'secondary',
  pending_approval: 'warning',
  approved: 'outline',
  issued: 'outline',
  sent: 'outline',
  viewed: 'warning',
  negotiation: 'warning',
  accepted: 'success',
  rejected: 'destructive',
  expired: 'destructive',
  revised: 'secondary',
  partially_paid: 'warning',
  paid: 'success',
  cancelled: 'destructive',
};

const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

export function CommercialDocumentsPage({ documentType }: { documentType: CommercialDocumentType }) {
  const meta = TYPE_META[documentType];
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'issueDate',
    sortOrder: 'desc',
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<CommercialDocumentItem | null>(null);
  const [viewing, setViewing] = React.useState<CommercialDocumentItem | null>(null);
  const [pdfPreviewDoc, setPdfPreviewDoc] = React.useState<CommercialDocumentItem | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<CommercialDocumentItem>({
    buildUrl: (r) => `/documents/${r.id}`,
    invalidateKeys: [['documents']],
    successTitle: 'Draft document deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    customerId: 'all',
    issueDate: { from: '', to: '' },
  });

  const docsQuery = useQuery({
    queryKey: ['documents', documentType, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => {
      const range = isDateRangeValue(filterValues.issueDate)
        ? filterValues.issueDate
        : { from: '', to: '' };
      return apiGet<CommercialDocumentItem[]>(
        '/documents',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          documentType,
          status: queryState.status,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
          issueFrom: range.from || undefined,
          issueTo: range.to || undefined,
          search: queryState.search || undefined,
        },
        { signal },
      );
    },
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const form = useForm<CreateCommercialDocumentInput>({
    resolver: zodResolver(createCommercialDocumentSchema),
    defaultValues: {
      documentType,
      customerId: '',
      siteId: null,
      issueDate: new Date().toISOString().slice(0, 10),
      dueDate: '',
      subject: '',
      notes: '',
      items: [{ description: '', quantity: 1, unitPrice: 0, taxRatePercent: 18 }],
    },
  });

  React.useEffect(() => {
    form.setValue('documentType', documentType);
  }, [documentType, form]);

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'items',
  });

  const watchedItems = form.watch('items');
  const liveTotals = React.useMemo(() => {
    let sub = 0;
    let tax = 0;
    for (const it of watchedItems ?? []) {
      const q = Number(it.quantity) || 0;
      const r = Number(it.unitPrice) || 0;
      const rate = Number(it.taxRatePercent) || 0;
      const lineSub = q * r;
      sub += lineSub;
      tax += lineSub * (rate / 100);
    }
    return { sub, tax, total: sub + tax };
  }, [watchedItems]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateCommercialDocumentInput) =>
      editing ? apiPatch(`/documents/${editing.id}`, payload) : apiPost('/documents', payload),
    onSuccess: () => {
      toast.success(editing ? `${meta.title.slice(0, -1)} updated` : `${meta.title.slice(0, -1)} created`);
      setCreateOpen(false);
      setEditing(null);
      form.reset({
        documentType,
        customerId: '',
        siteId: null,
        issueDate: new Date().toISOString().slice(0, 10),
        dueDate: '',
        subject: '',
        notes: '',
        items: [{ description: '', quantity: 1, unitPrice: 0, taxRatePercent: 18 }],
      });
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const navigate = useNavigate();

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CommercialDocumentStatus }) =>
      apiPost(`/documents/${id}/status`, { status }),
    onSuccess: () => {
      toast.success('Document status updated');
      void queryClient.invalidateQueries({ queryKey: ['documents'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const columns: DataTableColumn<CommercialDocumentItem>[] = [
    {
      key: 'documentNumber',
      header: 'Doc #',
      exportValue: (r) => r.documentNumber,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.documentNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer & Subject',
      exportValue: (r) => `${r.customerName} — ${r.subject}`,
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.subject}</p>
          <p className="text-xs text-muted-foreground">{r.customerName}</p>
        </div>
      ),
    },
    {
      key: 'issueDate',
      header: 'Issue Date',
      exportValue: (r) => r.issueDate,
      render: (r) => r.issueDate,
    },
    {
      key: 'totalAmount',
      header: 'Total (Incl. Tax)',
      exportValue: (r) => r.totalAmount,
      render: (r) => (
        <span className="font-semibold">{INR_FORMATTER.format(Number(r.totalAmount))}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status]}>{r.status.replace(/_/g, ' ').toUpperCase()}</Badge>
      ),
    },
  ];

  const rowActions: DataTableRowAction<CommercialDocumentItem>[] = [
    {
      label: 'Preview PDF',
      onClick: (row) => setPdfPreviewDoc(row),
    },
    {
      label: 'Download PDF',
      onClick: (row) => {
        window.open(`${clientEnv.VITE_API_BASE_URL}/documents/${row.id}/pdf`, '_blank', 'noopener,noreferrer');
      },
    },
    ...(documentType === 'estimate' && hasPermission('estimates.approve')
      ? [
          {
            label: 'Approve Estimate',
            disabled: (row: CommercialDocumentItem) => row.status !== 'draft' && row.status !== 'pending_approval',
            onClick: (row: CommercialDocumentItem) =>
              statusMutation.mutate({ id: row.id, status: 'approved' }),
          },
        ]
      : []),
    ...(documentType === 'invoice' && hasPermission('invoices.approve')
      ? [
          {
            label: 'Issue Invoice',
            disabled: (row: CommercialDocumentItem) => row.status !== 'draft' && row.status !== 'approved',
            onClick: (row: CommercialDocumentItem) =>
              statusMutation.mutate({ id: row.id, status: 'issued' }),
          },
        ]
      : []),
    ...(documentType === 'invoice' && hasPermission('finance.payment.manage')
      ? [
          {
            label: 'Record Payment',
            disabled: (row: CommercialDocumentItem) => row.status === 'paid' || row.status === 'cancelled',
            onClick: () => navigate('/finance/customer-payments'),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.description}
        actions={
          hasPermission('documents.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New {meta.title.slice(0, -1)}
            </Button>
          ) : null
        }
      />

      <DataTable
        data={docsQuery.data?.data ?? []}
        columns={columns}
        isLoading={docsQuery.isLoading}
        isFetching={docsQuery.isFetching}
        isError={docsQuery.isError}
        errorMessage={docsQuery.error?.message}
        onRetry={() => void docsQuery.refetch()}
        onRefresh={() => void docsQuery.refetch()}
        searchPlaceholder="Search document #, subject, or customer..."
        statusOptions={COMMERCIAL_DOCUMENT_STATUSES.map((s) => ({
          label: s.replace(/_/g, ' ').toUpperCase(),
          value: s,
        }))}
        filterConfig={
          [
            {
              key: 'customerId',
              label: 'Customer',
              type: 'select',
              allLabel: 'All Customers',
              options: (customersQuery.data?.data ?? []).map((c) => ({
                value: c.id,
                label: c.companyName,
              })),
            },
            {
              key: 'issueDate',
              label: 'Issue Date',
              type: 'date_range',
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        exportFilename={`revotek-${documentType}s`}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              documentType: r.documentType,
              customerId: r.customerId,
              siteId: r.siteId,
              issueDate: r.issueDate,
              dueDate: r.dueDate ?? '',
              subject: r.subject,
              notes: r.notes ?? '',
              items:
                r.items.length > 0
                  ? r.items.map((it) => ({
                      description: it.description,
                      quantity: Number(it.quantity),
                      unitPrice: Number(it.unitPrice),
                      taxRatePercent: Number(it.taxRatePercent),
                    }))
                  : [{ description: '', quantity: 1, unitPrice: 0, taxRatePercent: 18 }],
            });
            setCreateOpen(true);
          },
          canEdit: hasPermission('documents.update') || hasPermission('documents.create'),
          editDisabled: (r) => r.status !== 'draft',
          editTooltip: 'Edit Draft Document',
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('documents.create'),
          deleteDisabled: (r) => r.status !== 'draft',
          deleteTooltip: (r) =>
            r.status === 'draft' ? 'Delete Draft' : 'Only draft documents can be deleted',
          onDownload: (r, format) =>
            handleRecordDownload('commercial_document', r.id, format, `${r.documentNumber}_${r.documentType}`),
          canDownload: hasPermission('documents.read'),
          extraActions: rowActions,
        }}
        totalItems={docsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle={`No ${meta.title.toLowerCase()} yet`}
        emptyDescription="Create a commercial document with automatic server-side GST & PDF generation."
        emptyAction={
          hasPermission('documents.create') ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <FileDown className="h-4 w-4" aria-hidden="true" />
              Create {meta.title.slice(0, -1)}
            </Button>
          ) : null
        }
      />

      <Dialog
        open={createOpen}
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit Draft ${editing.documentNumber}` : `Create ${meta.title.slice(0, -1)}`}
            </DialogTitle>
            <DialogDescription>
              Subtotals, GST, and grand totals are computed authoritatively on the server.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="customerId"
                label="Customer"
                required
                options={(customersQuery.data?.data ?? []).map((c) => ({
                  label: `${c.customerCode} — ${c.companyName}`,
                  value: c.id,
                }))}
              />
              <TextInputField control={form.control} name="subject" label="Subject / Reference" required />
              <DatePickerField control={form.control} name="issueDate" label="Issue Date" required />
              <DatePickerField control={form.control} name="dueDate" label="Due / Validity Date" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Line Items</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => append({ description: '', quantity: 1, unitPrice: 0, taxRatePercent: 18 })}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Row
                </Button>
              </div>
              <div className="space-y-3">
                {fields.map((fieldItem, idx) => (
                  <div
                    key={fieldItem.id}
                    className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <TextInputField
                      control={form.control}
                      name={`items.${idx}.description`}
                      label="Description"
                      className="sm:col-span-5"
                      required
                    />
                    <TextInputField
                      control={form.control}
                      name={`items.${idx}.quantity`}
                      label="Qty"
                      type="number"
                      className="sm:col-span-2"
                      required
                    />
                    <TextInputField
                      control={form.control}
                      name={`items.${idx}.unitPrice`}
                      label="Rate (INR)"
                      type="number"
                      className="sm:col-span-2"
                      required
                    />
                    <TextInputField
                      control={form.control}
                      name={`items.${idx}.taxRatePercent`}
                      label="GST %"
                      type="number"
                      className="sm:col-span-2"
                      required
                    />
                    <div className="sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={fields.length <= 1}
                        onClick={() => remove(idx)}
                        aria-label="Remove row"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <TextareaField control={form.control} name="notes" label="Notes & Payment Terms" />

            <div className="flex flex-wrap justify-end gap-4 rounded-md border bg-muted/20 px-4 py-2 text-xs">
              <span>Subtotal: <strong>{INR_FORMATTER.format(liveTotals.sub)}</strong></span>
              <span>GST: <strong>{INR_FORMATTER.format(liveTotals.tax)}</strong></span>
              <span>Estimated Total: <strong className="text-primary">{INR_FORMATTER.format(liveTotals.total)}</strong></span>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : editing ? 'Update Draft' : 'Create Document'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.documentNumber} — ${viewing.subject}` : 'Document Details'}
        subtitle={viewing ? `${viewing.documentType.toUpperCase()} • ${viewing.customerName}` : undefined}
        badge={
          viewing ? (
            <Badge variant={STATUS_BADGE[viewing.status]}>
              {viewing.status.replace(/_/g, ' ').toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewing
            ? [
                {
                  title: 'Document Summary',
                  fields: [
                    { label: 'Document #', value: viewing.documentNumber },
                    { label: 'Customer', value: viewing.customerName },
                    { label: 'Issue Date', value: viewing.issueDate },
                    { label: 'Due Date', value: viewing.dueDate },
                    { label: 'Total Amount', value: INR_FORMATTER.format(Number(viewing.totalAmount)) },
                    { label: 'Paid Amount', value: INR_FORMATTER.format(Number(viewing.paidAmount)) },
                    { label: 'Notes', value: viewing.notes, span: 2 },
                  ],
                },
              ]
            : []
        }
      >
        {viewing && viewing.items.length > 0 ? (
          <div className="rounded-lg border p-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Line Items</h4>
            <div className="space-y-1.5 text-xs">
              {viewing.items.map((it) => (
                <div key={it.id} className="flex justify-between border-b pb-1">
                  <span>{it.description} ({it.quantity} &times; {INR_FORMATTER.format(Number(it.unitPrice))}, {it.taxRatePercent}% GST)</span>
                  <span className="font-semibold">{INR_FORMATTER.format(Number(it.lineTotal))}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </RecordDetailDialog>

      <DocumentPreviewDialog
        open={Boolean(pdfPreviewDoc)}
        onOpenChange={(o) => !o && setPdfPreviewDoc(null)}
        title={pdfPreviewDoc ? `${pdfPreviewDoc.documentNumber} — ${pdfPreviewDoc.subject}` : 'Commercial PDF'}
        subtitle={pdfPreviewDoc?.customerName}
        fileName={`${pdfPreviewDoc?.documentNumber ?? 'document'}.pdf`}
        mimeType="application/pdf"
        signedUrl={pdfPreviewDoc ? `${clientEnv.VITE_API_BASE_URL}/documents/${pdfPreviewDoc.id}/pdf` : null}
        canDownload
        canPrint
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="document"
        recordLabel={deleteState.target?.documentNumber}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
