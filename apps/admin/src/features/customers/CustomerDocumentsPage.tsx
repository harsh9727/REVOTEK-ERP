import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  CUSTOMER_DOCUMENT_CATEGORIES,
  type CustomerDocumentCategory,
  type CustomerDocumentItem,
  type CustomerItem,
} from '@revotek/shared';
import { Download, FileText, Plus, Shield } from 'lucide-react';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { DocumentPreviewDialog } from '@/components/shared/DocumentPreviewDialog';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import {
  fetchCustomerDocumentDownloadUrl,
  uploadFileViaSignedCloudinary,
} from '@/lib/media/cloudinary-upload';
import { formatLabel } from '@/features/crm/CrmBadges';

export function CustomerDocumentsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [customerId, setCustomerId] = React.useState('');
  const [category, setCategory] = React.useState<CustomerDocumentCategory>('agreement');
  const [documentName, setDocumentName] = React.useState('');
  const [expiryDate, setExpiryDate] = React.useState('');
  const [isConfidential, setIsConfidential] = React.useState(false);
  const [remarks, setRemarks] = React.useState('');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [previewState, setPreviewState] = React.useState<{
    open: boolean;
    doc: CustomerDocumentItem | null;
    url: string | null;
    loading: boolean;
  }>({ open: false, doc: null, url: null, loading: false });

  const [queryState, setQueryState] = React.useState<DataTableQueryState>({
    page: 1,
    pageSize: APP_CONSTANTS.defaultPageSize,
    search: '',
    status: 'all',
    fromDate: '',
    toDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    category: 'all',
    customerId: 'all',
  });

  const docsQuery = useQuery({
    queryKey: ['customers', 'documents', queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<CustomerDocumentItem[]>(
        '/customers/documents',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          category:
            typeof filterValues.category === 'string' && filterValues.category !== 'all'
              ? filterValues.category
              : undefined,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
        },
        { signal },
      ),
  });

  const customersQuery = useQuery({
    queryKey: ['customers', 'doc-lookup'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });

  const archiveMutation = useMutation({
    mutationFn: (docId: string) => apiPost(`/customers/documents/${docId}/archive`),
    onSuccess: () => {
      toast.success('Document archived');
      void queryClient.invalidateQueries({ queryKey: ['customers', 'documents'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerId || !selectedFile || documentName.trim().length < 2) {
      toast.error('Validation', 'Select a customer, document name, and file.');
      return;
    }
    setUploading(true);
    try {
      const asset = await uploadFileViaSignedCloudinary({
        file: selectedFile,
        category: category === 'site_photo' ? 'site_photo' : 'customer_document',
        relatedEntityType: 'customer',
        relatedEntityId: customerId,
      });
      await apiPost('/customers/documents', {
        customerId,
        mediaAssetId: asset.id,
        category,
        documentName: documentName.trim(),
        expiryDate: expiryDate || undefined,
        isConfidential,
        remarks: remarks || undefined,
      });
      toast.success('Customer document uploaded');
      setOpen(false);
      setDocumentName('');
      setRemarks('');
      setSelectedFile(null);
      void queryClient.invalidateQueries({ queryKey: ['customers', 'documents'] });
    } catch (err) {
      toast.error('Upload failed', err instanceof Error ? err.message : 'Unable to upload file');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadDoc = async (doc: CustomerDocumentItem) => {
    setPreviewState({ open: true, doc, url: null, loading: true });
    try {
      const signed = await fetchCustomerDocumentDownloadUrl(doc.id);
      setPreviewState({ open: true, doc, url: signed.signedUrl, loading: false });
    } catch (err) {
      setPreviewState({ open: false, doc: null, url: null, loading: false });
      toast.error('Download blocked', err instanceof Error ? err.message : 'Unable to generate link');
    }
  };

  const columns: DataTableColumn<CustomerDocumentItem>[] = [
    {
      key: 'documentCode',
      header: 'Doc #',
      exportValue: (r) => r.documentCode,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.documentCode}</span>,
    },
    {
      key: 'documentName',
      header: 'Document & Customer',
      exportValue: (r) => `${r.documentName} (${r.customerName ?? ''})`,
      render: (r) => (
        <div>
          <p className="flex items-center gap-1 font-medium">
            {r.documentName}
            {r.isConfidential ? <Shield className="h-3 w-3 text-amber-600" /> : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {r.customerName} {r.siteName ? `• ${r.siteName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      exportValue: (r) => r.category,
      render: (r) => <Badge variant="outline">{formatLabel(r.category)}</Badge>,
    },
    {
      key: 'expiryDate',
      header: 'Expiry Date',
      exportValue: (r) => r.expiryDate ?? '—',
      render: (r) => r.expiryDate || '—',
    },
    {
      key: 'status',
      header: 'Status',
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={r.status === 'active' ? 'success' : 'secondary'}>
          {r.status.toUpperCase()}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Documents Vault"
        description="Securely store agreements, AMC contracts, GST/PAN certificates, purchase orders, and site inspection files."
        actions={
          hasPermission('customer_documents.manage') || hasPermission('customers.update') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" />
              Upload Document
            </Button>
          ) : null
        }
      />

      <DataTable
        data={docsQuery.data?.data ?? []}
        columns={columns}
        isLoading={docsQuery.isLoading}
        isFetching={docsQuery.isFetching}
        onRefresh={() => void docsQuery.refetch()}
        searchPlaceholder="Search doc code, title, customer..."
        filterConfig={
          [
            {
              key: 'category',
              label: 'Category',
              type: 'select',
              allLabel: 'All Categories',
              options: CUSTOMER_DOCUMENT_CATEGORIES.map((c) => ({ label: formatLabel(c), value: c })),
            },
            {
              key: 'customerId',
              label: 'Customer',
              type: 'select',
              allLabel: 'All Customers',
              options: (customersQuery.data?.data ?? []).map((c) => ({
                label: c.companyName,
                value: c.id,
              })),
            },
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        totalItems={docsQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        exportFilename="revotek-customer-documents"
        crudActions={{
          extraActions: [
            {
              label: 'Download / Preview',
              onClick: (r) => void handleDownloadDoc(r),
            },
            ...(hasPermission('customer_documents.manage') || hasPermission('customers.update')
              ? [
                  {
                    label: 'Archive',
                    destructive: true,
                    disabled: (r: CustomerDocumentItem) => r.status === 'archived',
                    onClick: (r: CustomerDocumentItem) => archiveMutation.mutate(r.id),
                  },
                ]
              : []),
          ],
        }}
        emptyTitle="No customer documents uploaded"
        emptyDescription="Upload signed agreements, GST certificates, POs, or site photos linked cleanly to Cloudinary."
        emptyAction={
          hasPermission('customer_documents.manage') || hasPermission('customers.update') ? (
            <Button type="button" size="sm" onClick={() => setOpen(true)}>
              <FileText className="h-4 w-4" />
              Upload Document
            </Button>
          ) : null
        }
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload Customer Document</DialogTitle>
            <DialogDescription>
              Files are encrypted at rest via Cloudinary signed access URLs. Max 10 MB for documents / 500 KB for images.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleUploadSubmit(e)} className="space-y-3 text-sm">
            <div>
              <Label>Customer *</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                required
              >
                <option value="">Select Customer...</option>
                {(customersQuery.data?.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerCode} — {c.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Category *</Label>
              <select
                className="mt-1 h-9 w-full rounded-md border bg-background px-2"
                value={category}
                onChange={(e) => setCategory(e.target.value as CustomerDocumentCategory)}
              >
                {CUSTOMER_DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {formatLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Document Title *</Label>
              <Input
                className="mt-1"
                value={documentName}
                onChange={(e) => setDocumentName(e.target.value)}
                placeholder="e.g. Signed 2026 AMC Agreement"
                required
              />
            </div>
            <div>
              <Label>Expiry Date (Optional)</Label>
              <Input type="date" className="mt-1" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
            </div>
            <div>
              <Label>Select File *</Label>
              <Input
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp"
                className="mt-1"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                required
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={isConfidential}
                onChange={(e) => setIsConfidential(e.target.checked)}
              />
              Mark as Confidential (requires elevated document access permission)
            </label>
            <div>
              <Label>Remarks</Label>
              <Input className="mt-1" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={uploading}>
                <Download className="h-4 w-4" />
                {uploading ? 'Uploading...' : 'Upload & Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DocumentPreviewDialog
        open={previewState.open}
        onOpenChange={(next) => setPreviewState((p) => ({ ...p, open: next }))}
        title={previewState.doc?.documentName ?? 'Customer Document Preview'}
        subtitle={previewState.doc ? `${previewState.doc.documentCode} • ${previewState.doc.customerName ?? ''}` : undefined}
        fileName={previewState.doc?.originalFilename ?? 'document.pdf'}
        mimeType={previewState.doc?.mimeType ?? 'application/pdf'}
        signedUrl={previewState.url}
        isLoading={previewState.loading}
        canDownload
        canPrint={!previewState.doc?.isConfidential}
      />
    </div>
  );
}
