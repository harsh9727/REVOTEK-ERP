import * as React from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  APP_CONSTANTS,
  DMS_DOCUMENT_STATUSES,
  DMS_RELATED_MODULES,
  type CustomerItem,
  type DepartmentItem,
  type DmsCategoryItem,
  type DmsDocumentItem,
  type DmsQuickView,
  type EmployeeItem,
} from '@revotek/shared';
import { Download, FileArchive, Plus, Star } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
  DataTable,
  type DataTableBulkAction,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { isDateRangeValue } from '@/components/shared/filter-types';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { clientEnv } from '@/config/env';
import { apiClient, apiGet, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { fetchDmsDocumentDownloadUrl } from '@/lib/media/cloudinary-upload';
import { DmsDocumentDetailModal } from './DmsDocumentDetailModal';
import { DmsUploadModal } from './DmsUploadModal';

const STATUS_BADGE: Record<string, 'success' | 'warning' | 'destructive' | 'secondary' | 'default'> = {
  draft: 'secondary',
  pending_approval: 'warning',
  approved: 'success',
  rejected: 'destructive',
  changes_requested: 'warning',
  archived: 'secondary',
};

const MODE_TITLES: Record<DmsQuickView, { title: string; desc: string }> = {
  all: { title: 'All Documents Vault', desc: 'Centralized repository of company, HR, customer, AMC, site, elevator, finance, and compliance documents.' },
  my: { title: 'My Documents', desc: 'Documents uploaded by or assigned to your employee account.' },
  recent: { title: 'Recent Documents', desc: 'Latest documents uploaded or updated across authorized modules.' },
  shared: { title: 'Shared With Me', desc: 'Controlled documents explicitly shared with you, your department, or role.' },
  pending_approvals: { title: 'Pending Document Approvals', desc: 'Submitted files awaiting multi-level review and approval sign-off.' },
  expiring: { title: 'Expiring Documents', desc: 'Certificates, agreements, licenses, and AMC contracts expiring within 30 days.' },
  expired: { title: 'Expired Documents', desc: 'Expired documents requiring updated version renewal (retention preserved).' },
  archived: { title: 'Archived Documents', desc: 'Archived files preserved safely per organizational retention rules.' },
  favorites: { title: 'Favorite Documents', desc: 'Quick-access starred documents.' },
};

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentLibraryPage({ mode = 'all' }: { mode?: DmsQuickView }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [detailState, setDetailState] = React.useState<{
    id: string;
    tab: 'overview' | 'versions' | 'approvals' | 'sharing' | 'retention' | 'activity';
  } | null>(null);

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
    categoryId: 'all',
    relatedModule: 'all',
    customerId: 'all',
    employeeId: 'all',
    departmentId: 'all',
    status: 'all',
    archived: mode === 'archived' ? 'true' : 'false',
    uploadRange: { from: '', to: '' },
    expiryRange: { from: '', to: '' },
    tag: '',
  });

  const uploadRange = isDateRangeValue(filterValues.uploadRange) ? filterValues.uploadRange : undefined;
  const expiryRange = isDateRangeValue(filterValues.expiryRange) ? filterValues.expiryRange : undefined;

  const docsQuery = useQuery({
    queryKey: ['dms', 'documents', mode, queryState, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<DmsDocumentItem[]>(
        '/dms/documents',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
          quickView: mode,
          categoryId:
            typeof filterValues.categoryId === 'string' && filterValues.categoryId !== 'all'
              ? filterValues.categoryId
              : undefined,
          relatedModule:
            typeof filterValues.relatedModule === 'string' && filterValues.relatedModule !== 'all'
              ? filterValues.relatedModule
              : undefined,
          customerId:
            typeof filterValues.customerId === 'string' && filterValues.customerId !== 'all'
              ? filterValues.customerId
              : undefined,
          employeeId:
            typeof filterValues.employeeId === 'string' && filterValues.employeeId !== 'all'
              ? filterValues.employeeId
              : undefined,
          departmentId:
            typeof filterValues.departmentId === 'string' && filterValues.departmentId !== 'all'
              ? filterValues.departmentId
              : undefined,
          status:
            typeof filterValues.status === 'string' && filterValues.status !== 'all'
              ? filterValues.status
              : undefined,
          archived:
            typeof filterValues.archived === 'string'
              ? filterValues.archived
              : mode === 'archived'
                ? 'true'
                : 'false',
          uploadFrom: uploadRange?.from || undefined,
          uploadTo: uploadRange?.to || undefined,
          expiryFrom: expiryRange?.from || undefined,
          expiryTo: expiryRange?.to || undefined,
          tag: typeof filterValues.tag === 'string' && filterValues.tag.trim() ? filterValues.tag.trim() : undefined,
        },
        { signal },
      ),
  });

  const catsQuery = useQuery({
    queryKey: ['dms', 'categories'],
    queryFn: () => apiGet<DmsCategoryItem[]>('/dms/categories'),
  });
  const customersQuery = useQuery({
    queryKey: ['customers', 'dms-filter'],
    queryFn: () => apiGet<CustomerItem[]>('/customers', { page: 1, pageSize: 100 }),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'dms-filter'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });
  const deptsQuery = useQuery({
    queryKey: ['hr', 'departments', 'dms-filter'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
  });

  const deleteState = useConfirmDeleteState<DmsDocumentItem>({
    buildUrl: (d) => `/dms/documents/${d.id}`,
    invalidateKeys: [['dms']],
    successTitle: 'Document deleted',
    buildSuccessMessage: (d) => `${d.documentNumber} was removed.`,
  });

  const favMutation = useMutation({
    mutationFn: (docId: string) => apiPost(`/dms/documents/${docId}/favorite`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['dms'] }),
  });

  const archiveMutation = useMutation({
    mutationFn: (docId: string) => apiPost(`/dms/documents/${docId}/archive`, { reason: 'Archived from library' }),
    onSuccess: () => {
      toast.success('Document archived');
      void queryClient.invalidateQueries({ queryKey: ['dms'] });
    },
    onError: (err) => toast.error('Archive failed', err.message),
  });

  const handleAuthorizedDownload = async (doc: DmsDocumentItem) => {
    try {
      const res = await fetchDmsDocumentDownloadUrl(doc.id);
      window.open(res.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error('Download failed', err instanceof Error ? err.message : 'Unable to download');
    }
  };

  const handleBulkZip = async (rows: DmsDocumentItem[]) => {
    try {
      const response = await apiClient.post(
        '/dms/documents/bulk-zip',
        { documentIds: rows.map((r) => r.id) },
        { responseType: 'blob' },
      );
      const blobUrl = URL.createObjectURL(response.data as Blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `revotek-documents-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      toast.success('ZIP ready', `Bundled ${rows.length} document(s).`);
    } catch (err) {
      toast.error('Bulk ZIP failed', err instanceof Error ? err.message : 'Unable to bundle files');
    }
  };

  const bulkActions: DataTableBulkAction<DmsDocumentItem>[] = [
    {
      label: 'Download ZIP Bundle',
      onClick: (rows) => void handleBulkZip(rows),
    },
  ];

  const columns: DataTableColumn<DmsDocumentItem>[] = [
    {
      key: 'documentNumber',
      header: 'Document ID',
      sortable: true,
      exportValue: (r) => r.documentNumber,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => favMutation.mutate(r.id)}
            title="Toggle Favorite"
            className="text-muted-foreground hover:text-amber-500"
          >
            <Star className={`h-3.5 w-3.5 ${r.isFavorite ? 'fill-amber-400 text-amber-500' : ''}`} />
          </button>
          <span className="font-mono text-xs font-semibold text-primary">{r.documentNumber}</span>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Document Name',
      sortable: true,
      exportValue: (r) => r.title,
      render: (r) => (
        <div>
          <p className="font-medium">{r.title}</p>
          <p className="text-xs text-muted-foreground">
            {r.fileName} • v{r.currentVersionNumber}.0
          </p>
        </div>
      ),
    },
    {
      key: 'categoryName',
      header: 'Category',
      exportValue: (r) => r.categoryName,
      render: (r) => <Badge variant="outline">{r.categoryName}</Badge>,
    },
    {
      key: 'relatedModule',
      header: 'Module & Record',
      exportValue: (r) => `${r.relatedModule} ${r.relatedRecordLabel ?? ''}`.trim(),
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium uppercase">{r.relatedModule}</p>
          <p className="text-muted-foreground">{r.relatedRecordLabel ?? '—'}</p>
        </div>
      ),
    },
    {
      key: 'fileSizeBytes',
      header: 'File / Size',
      sortable: true,
      exportValue: (r) => `${r.fileExtension.toUpperCase()} ${formatSize(r.fileSizeBytes)}`,
      render: (r) => (
        <span className="font-mono text-xs">
          {r.fileExtension.toUpperCase()} • {formatSize(r.fileSizeBytes)}
        </span>
      ),
    },
    {
      key: 'uploadedByName',
      header: 'Uploaded',
      sortable: true,
      exportValue: (r) => `${r.uploadedByName ?? 'System'} (${r.createdAt.slice(0, 10)})`,
      render: (r) => (
        <div className="text-xs">
          <p>{r.uploadedByName ?? 'System'}</p>
          <p className="font-mono text-muted-foreground">{r.createdAt.slice(0, 10)}</p>
        </div>
      ),
    },
    {
      key: 'expiryDate',
      header: 'Expiry Date',
      sortable: true,
      exportValue: (r) => r.expiryDate ?? 'None',
      render: (r) =>
        r.expiryDate ? (
          <Badge variant={r.isExpired ? 'destructive' : 'outline'} className="font-mono text-xs">
            {r.expiryDate}
          </Badge>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Approval Status',
      sortable: true,
      exportValue: (r) => r.status,
      render: (r) => (
        <Badge variant={STATUS_BADGE[r.status] ?? 'secondary'}>
          {r.status.replace(/_/g, ' ').toUpperCase()}
        </Badge>
      ),
    },
  ];

  const filterConfig: FilterFieldConfig[] = [
    {
      key: 'categoryId',
      label: 'Category',
      type: 'select',
      allLabel: 'All Categories',
      options: (catsQuery.data?.data ?? []).map((c) => ({ label: c.name, value: c.id })),
    },
    {
      key: 'relatedModule',
      label: 'Related Module',
      type: 'select',
      allLabel: 'All Modules',
      options: DMS_RELATED_MODULES.map((m) => ({ label: m.toUpperCase(), value: m })),
    },
    {
      key: 'customerId',
      label: 'Customer',
      type: 'select',
      allLabel: 'All Customers',
      options: (customersQuery.data?.data ?? []).map((c) => ({ label: c.companyName, value: c.id })),
    },
    {
      key: 'employeeId',
      label: 'Employee',
      type: 'select',
      allLabel: 'All Employees',
      options: (employeesQuery.data?.data ?? []).map((e) => ({ label: e.fullName, value: e.id })),
    },
    {
      key: 'departmentId',
      label: 'Department',
      type: 'select',
      allLabel: 'All Departments',
      options: (deptsQuery.data?.data ?? []).map((d) => ({ label: d.name, value: d.id })),
    },
    {
      key: 'status',
      label: 'Approval Status',
      type: 'select',
      allLabel: 'All Statuses',
      options: DMS_DOCUMENT_STATUSES.map((s) => ({ label: s.replace(/_/g, ' ').toUpperCase(), value: s })),
    },
    {
      key: 'archived',
      label: 'Archive Scope',
      type: 'select',
      allLabel: 'Active Only',
      options: [
        { value: 'false', label: 'Active Documents' },
        { value: 'true', label: 'Archived Only' },
        { value: 'all', label: 'Include Archived' },
      ],
    },
    { key: 'uploadRange', label: 'Upload Date Range', type: 'date_range' },
    { key: 'expiryRange', label: 'Expiry Date Range', type: 'date_range' },
    { key: 'tag', label: 'Tag Keyword', type: 'text', placeholder: 'e.g. iso9001' },
  ];

  const header = MODE_TITLES[mode];

  return (
    <div className="space-y-6">
      <PageHeader
        title={header.title}
        description={header.desc}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.open(`${clientEnv.VITE_API_BASE_URL}/dms/reports/pdf?reportType=document_register`, '_blank', 'noopener,noreferrer')}
            >
              <Download className="h-4 w-4" />
              Register PDF
            </Button>
            {hasPermission('dms.create') || hasPermission('media.upload') ? (
              <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                <Plus className="h-4 w-4" />
                Upload Document
              </Button>
            ) : null}
          </div>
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
        searchPlaceholder="Search doc ID, title, filename, customer, employee, AMC, tags..."
        queryState={queryState}
        onQueryChange={setQueryState}
        totalItems={docsQuery.data?.meta.pagination?.totalItems ?? 0}
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((p) => ({ ...p, page: 1 }));
        }}
        bulkActions={bulkActions}
        canExport={hasPermission('dms.export') || hasPermission('dms.read') || hasPermission('documents.read')}
        exportFilename={`revotek-dms-${mode}`}
        crudActions={{
          onView: (r) => setDetailState({ id: r.id, tab: 'overview' }),
          onEdit: (r) => setDetailState({ id: r.id, tab: 'overview' }),
          canEdit: hasPermission('dms.update') || hasPermission('dms.create'),
          onDownload: (r) => void handleAuthorizedDownload(r),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: (r) => !r.legalHold && hasPermission('dms.delete'),
          extraActions: [
            {
              label: 'Version History',
              onClick: (r) => setDetailState({ id: r.id, tab: 'versions' }),
            },
            {
              label: 'Archive Document',
              disabled: (r) => r.status === 'archived' || !hasPermission('dms.archive'),
              onClick: (r) => archiveMutation.mutate(r.id),
            },
          ],
        }}
        emptyTitle="No matching documents"
        emptyDescription="Upload documents or clear active filters to view authorized records."
        emptyAction={
          hasPermission('dms.create') || hasPermission('media.upload') ? (
            <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
              <FileArchive className="h-4 w-4" />
              Upload First Document
            </Button>
          ) : undefined
        }
      />

      <DmsUploadModal open={uploadOpen} onOpenChange={setUploadOpen} />

      <DmsDocumentDetailModal
        documentId={detailState?.id ?? null}
        initialTab={detailState?.tab ?? 'overview'}
        onClose={() => setDetailState(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(next) => { if (!next) deleteState.setTarget(null); }}
        title="Permanently delete document"
        description={`Delete ${deleteState.target?.documentNumber} (${deleteState.target?.title})? Active retention policies or Legal Hold will block deletion.`}
        confirmLabel="Delete Document"
        variant="destructive"
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
