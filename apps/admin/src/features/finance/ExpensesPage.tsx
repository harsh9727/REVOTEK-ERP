import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  EXPENSE_STATUSES,
  EXPENSE_TYPES,
  PAYMENT_MODES,
  type AmcContractItem,
  type CreateExpenseCategoryInput,
  type CreateExpenseInput,
  type DepartmentItem,
  type EmployeeItem,
  type ExpenseCategoryItem,
  type ExpenseItem,
  type ExpenseStatus,
} from '@revotek/shared';
import { AlertTriangle, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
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
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { uploadFileViaSignedCloudinaryWithProgress } from '@/lib/media/cloudinary-upload';
import { formatInr, formatStatusLabel, hasAnyPerm } from './finance-helpers';

const EXP_BADGE: Record<ExpenseStatus, 'outline' | 'warning' | 'success' | 'destructive'> = {
  draft: 'outline',
  submitted: 'warning',
  pending: 'warning',
  pending_approval: 'warning',
  approved: 'success',
  rejected: 'destructive',
  partially_paid: 'warning',
  fully_paid: 'success',
  cancelled: 'destructive',
};

export function ExpensesPage({ mode }: { mode: 'expenses' | 'categories' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editingExp, setEditingExp] = React.useState<ExpenseItem | null>(null);
  const [editingCat, setEditingCat] = React.useState<ExpenseCategoryItem | null>(null);
  const [viewingExp, setViewingExp] = React.useState<ExpenseItem | null>(null);
  const [viewingCat, setViewingCat] = React.useState<ExpenseCategoryItem | null>(null);
  const [cancellingExp, setCancellingExp] = React.useState<ExpenseItem | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');
  const [billFileName, setBillFileName] = React.useState('');
  const handleRecordDownload = useRecordDownload();
  const deleteExpState = useConfirmDeleteState<ExpenseItem>({
    buildUrl: (r) => `/finance/expenses/${r.id}`,
    invalidateKeys: [['finance', 'expenses']],
    successTitle: 'Expense deleted',
  });
  const deleteCatState = useConfirmDeleteState<ExpenseCategoryItem>({
    buildUrl: (r) => `/finance/expense-categories/${r.id}`,
    invalidateKeys: [['finance', 'expense-categories']],
    successTitle: 'Expense category deleted',
  });

  const expensesQuery = useQuery({
    queryKey: ['finance', 'expenses'],
    queryFn: () => apiGet<ExpenseItem[]>('/finance/expenses'),
    enabled: mode === 'expenses',
  });

  const categoriesQuery = useQuery({
    queryKey: ['finance', 'expense-categories'],
    queryFn: () => apiGet<ExpenseCategoryItem[]>('/finance/expense-categories'),
  });
  const amcContractsQuery = useQuery({
    queryKey: ['amc', 'contracts', 'expense-lookup'],
    queryFn: () => apiGet<AmcContractItem[]>('/amc/contracts', { page: 1, pageSize: 100 }),
    enabled: mode === 'expenses' && hasPermission('amc.read'),
  });
  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'expense-lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
    enabled: mode === 'expenses' && hasPermission('employees.read'),
  });
  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments', 'expense-lookup'],
    queryFn: () => apiGet<DepartmentItem[]>('/hr/departments'),
    enabled: mode === 'expenses' && hasPermission('departments.read'),
  });

  const categories = React.useMemo(() => categoriesQuery.data?.data ?? [], [categoriesQuery.data]);
  const today = new Date().toISOString().slice(0, 10);

  const expForm = useForm<CreateExpenseInput>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: {
      categoryId: '',
      expenseType: 'standard',
      expenseDate: today,
      vendorName: '',
      amount: 0,
      discountAmount: 0,
      gstRatePercent: 0,
      description: '',
      submitForApproval: true,
    },
  });

  const catForm = useForm<CreateExpenseCategoryInput>({
    resolver: zodResolver(createExpenseCategorySchema),
    defaultValues: { code: '', name: '', description: '', isActive: true },
  });

  const createExp = useMutation({
    mutationFn: (payload: CreateExpenseInput) =>
      editingExp
        ? apiPatch(`/finance/expenses/${editingExp.id}`, payload)
        : apiPost('/finance/expenses', payload),
    onSuccess: () => {
      toast.success(editingExp ? 'Expense updated' : 'Expense recorded');
      setOpen(false);
      setEditingExp(null);
      expForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const submitExp = useMutation({
    mutationFn: (id: string) => apiPatch(`/finance/expenses/${id}/submit`, {}),
    onSuccess: () => {
      toast.success('Expense submitted for approval');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
    },
    onError: (err) => toast.error('Submit failed', err.message),
  });

  const createCat = useMutation({
    mutationFn: (payload: CreateExpenseCategoryInput) =>
      editingCat
        ? apiPatch(`/finance/expense-categories/${editingCat.id}`, payload)
        : apiPost('/finance/expense-categories', payload),
    onSuccess: () => {
      toast.success(editingCat ? 'Expense category updated' : 'Expense category saved');
      setOpen(false);
      setEditingCat(null);
      catForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance', 'expense-categories'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const decideExp = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      apiPatch(`/finance/expenses/${id}/decision`, { status }),
    onSuccess: () => {
      toast.success('Expense status updated');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const cancelExp = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPatch(`/finance/expenses/${id}/cancel`, { reason }),
    onSuccess: () => {
      toast.success('Expense cancelled');
      setCancellingExp(null);
      setCancelReason('');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Cancellation failed', err.message),
  });

  const canSubmit = hasAnyPerm(hasPermission, ['expenses.approve', 'finance.expense.submit']);
  const canApprove = hasAnyPerm(hasPermission, ['expenses.approve', 'finance.approval.decide']);

  const expColumns: DataTableColumn<ExpenseItem>[] = [
    {
      key: 'expenseNumber',
      header: 'Expense #',
      exportValue: (r) => r.expenseNumber,
      render: (r) => (
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-semibold">{r.expenseNumber}</span>
          {r.duplicateFlag && (
            <Badge variant="destructive" className="gap-1 px-1.5 py-0 text-[10px]">
              <AlertTriangle className="h-3 w-3" /> Dup Bill
            </Badge>
          )}
        </div>
      ),
    },
    { key: 'expenseDate', header: 'Date', exportValue: (r) => r.expenseDate, render: (r) => <span className="font-mono text-xs">{r.expenseDate}</span> },
    {
      key: 'categoryName',
      header: 'Category / Type',
      exportValue: (r) => r.categoryName,
      render: (r) => (
        <div>
          <p className="font-medium">{r.categoryName}</p>
          <p className="text-[11px] text-muted-foreground">
            {formatStatusLabel(r.expenseType || 'standard')}
            {r.departmentName ? ` • ${r.departmentName}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'vendorName',
      header: 'Payee / Vendor',
      exportValue: (r) => r.vendorName,
      render: (r) => (
        <div>
          <p>{r.vendorName}</p>
          {r.billNumber && <p className="font-mono text-[11px] text-muted-foreground">Bill: {r.billNumber}</p>}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Total (INR)',
      exportValue: (r) => r.totalAmount || r.amount,
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold">{formatInr(r.totalAmount || r.amount)}</span>
          {Number(r.gstAmount || 0) > 0 && (
            <p className="text-[11px] text-muted-foreground">GST: {formatInr(r.gstAmount)}</p>
          )}
        </div>
      ),
    },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={EXP_BADGE[r.status]}>{formatStatusLabel(r.status)}</Badge> },
  ];

  const catColumns: DataTableColumn<ExpenseCategoryItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Category Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'description', header: 'Description', exportValue: (r) => r.description ?? '', render: (r) => r.description || '—' },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  const rowActions: DataTableRowAction<ExpenseItem>[] = [
    ...(canSubmit
      ? [
          {
            label: 'Submit for Approval',
            disabled: (r: ExpenseItem) => r.status !== 'draft',
            onClick: (r: ExpenseItem) => submitExp.mutate(r.id),
          },
        ]
      : []),
    ...(canApprove
      ? [
          {
            label: 'Approve Expense',
            disabled: (r: ExpenseItem) => !['pending', 'pending_approval', 'submitted'].includes(r.status),
            onClick: (r: ExpenseItem) => decideExp.mutate({ id: r.id, status: 'approved' }),
          },
          {
            label: 'Reject Expense',
            destructive: true,
            disabled: (r: ExpenseItem) => !['pending', 'pending_approval', 'submitted'].includes(r.status),
            onClick: (r: ExpenseItem) => decideExp.mutate({ id: r.id, status: 'rejected' }),
          },
          {
            label: 'Cancel Expense',
            destructive: true,
            disabled: (r: ExpenseItem) => ['cancelled', 'fully_paid'].includes(r.status),
            onClick: (r: ExpenseItem) => {
              setCancellingExp(r);
              setCancelReason('');
            },
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'expenses' ? 'Expenses' : 'Expense Categories'}
        description={
          mode === 'expenses'
            ? 'Record site travel, fuel claims, employee reimbursements, advances, and operational expenses with GST breakup, duplicate bill alerts, and approval workflows.'
            : 'Manage chart-of-accounts expense categories.'
        }
        actions={
          canSubmit ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mode === 'expenses' ? 'Add Expense' : 'Add Category'}
            </Button>
          ) : null
        }
      />

      {mode === 'expenses' ? (
        <DataTable
          data={expensesQuery.data?.data ?? []}
          columns={expColumns}
          isLoading={expensesQuery.isLoading}
          isError={expensesQuery.isError}
          errorMessage={expensesQuery.error?.message}
          onRetry={() => void expensesQuery.refetch()}
          onRefresh={() => void expensesQuery.refetch()}
          searchPlaceholder="Search expense #, vendor, bill #, or category..."
          filterConfig={[
            {
              key: 'categoryId',
              label: 'Category',
              type: 'select',
              allLabel: 'All Categories',
              options: categories.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: 'status',
              label: 'Approval Status',
              type: 'select',
              allLabel: 'All Statuses',
              options: EXPENSE_STATUSES.map((s) => ({ value: s, label: formatStatusLabel(s) })),
            },
            {
              key: 'expenseDate',
              label: 'Expense Date',
              type: 'date_range',
            },
          ]}
          exportFilename="revotek-expenses"
          crudActions={{
            onView: (r) => setViewingExp(r),
            onEdit: (r) => {
              setEditingExp(r);
              expForm.reset({
                categoryId: r.categoryId,
                expenseType: r.expenseType || 'standard',
                expenseDate: r.expenseDate,
                vendorName: r.vendorName,
                amount: Number(r.amount),
                discountAmount: Number(r.discountAmount || 0),
                billNumber: r.billNumber ?? '',
                paymentMode: r.paymentMode ?? undefined,
                amcContractId: r.amcContractId ?? undefined,
                description: r.description,
              });
              setOpen(true);
            },
            canEdit: hasPermission('expenses.approve'),
            editDisabled: (r) => !['draft', 'pending', 'pending_approval', 'submitted'].includes(r.status),
            editTooltip: (r) =>
              ['draft', 'pending', 'pending_approval', 'submitted'].includes(r.status)
                ? 'Edit Expense'
                : 'Finalized expenses cannot be edited',
            onDelete: (r) => deleteExpState.setTarget(r),
            canDelete: hasPermission('expenses.approve'),
            deleteDisabled: (r) => !['draft', 'pending', 'pending_approval', 'submitted'].includes(r.status),
            deleteTooltip: (r) =>
              ['draft', 'pending', 'pending_approval', 'submitted'].includes(r.status)
                ? 'Delete Expense'
                : 'Approved/rejected expenses are preserved in financial history',
            onDownload: (r, format) =>
              handleRecordDownload('expense', r.id, format, `${r.expenseNumber}_Expense_Report`),
            canDownload: hasPermission('expenses.read'),
            extraActions: rowActions,
          }}
          emptyTitle="No expenses recorded"
        />
      ) : (
        <DataTable
          data={categories}
          columns={catColumns}
          isLoading={categoriesQuery.isLoading}
          isError={categoriesQuery.isError}
          errorMessage={categoriesQuery.error?.message}
          onRetry={() => void categoriesQuery.refetch()}
          onRefresh={() => void categoriesQuery.refetch()}
          crudActions={{
            onView: (r) => setViewingCat(r),
            onEdit: (r) => {
              setEditingCat(r);
              catForm.reset({
                code: r.code,
                name: r.name,
                description: r.description ?? '',
                isActive: r.isActive,
              });
              setOpen(true);
            },
            canEdit: hasPermission('expenses.approve'),
            onDelete: (r) => deleteCatState.setTarget(r),
            canDelete: hasPermission('expenses.approve'),
          }}
          exportFilename="revotek-expense-categories"
          emptyTitle="No expense categories"
        />
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setEditingExp(null);
            setEditingCat(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {mode === 'expenses'
                ? editingExp
                  ? `Edit ${editingExp.expenseNumber}`
                  : 'Submit Expense / Claim Voucher'
                : editingCat
                  ? `Edit ${editingCat.code}`
                  : 'Create Expense Category'}
            </DialogTitle>
            <DialogDescription>
              {mode === 'expenses'
                ? 'Supports standard expenses, employee/travel/fuel claims, advances, GST split, and duplicate bill detection.'
                : 'Add an accounting expense category.'}
            </DialogDescription>
          </DialogHeader>
          {mode === 'expenses' ? (
            <form className="space-y-4" onSubmit={expForm.handleSubmit((data) => createExp.mutate(data))}>
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField
                  control={expForm.control}
                  name="categoryId"
                  label="Category"
                  required
                  options={categories.filter((c) => c.isActive).map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))}
                />
                <SelectField
                  control={expForm.control}
                  name="expenseType"
                  label="Expense / Claim Type"
                  options={EXPENSE_TYPES.map((t) => ({ value: t, label: formatStatusLabel(t) }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <DatePickerField control={expForm.control} name="expenseDate" label="Expense Date" required />
                <TextInputField control={expForm.control} name="amount" label="Base Amount (INR)" type="number" required />
                <TextInputField control={expForm.control} name="discountAmount" label="Discount (INR)" type="number" />
                <TextInputField control={expForm.control} name="gstRatePercent" label="GST %" type="number" />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <TextInputField control={expForm.control} name="vendorName" label="Vendor / Payee" required />
                <TextInputField control={expForm.control} name="billNumber" label="Vendor Bill # (Dup Check)" />
                <SelectField
                  control={expForm.control}
                  name="paymentMode"
                  label="Payment Mode"
                  options={PAYMENT_MODES.map((m) => ({ value: m, label: formatStatusLabel(m) }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <SelectField
                  control={expForm.control}
                  name="departmentId"
                  label="Department (Optional)"
                  options={(departmentsQuery.data?.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                />
                <SelectField
                  control={expForm.control}
                  name="employeeId"
                  label="Employee Claim Ref"
                  options={(employeesQuery.data?.data ?? []).map((e) => ({ value: e.id, label: `${e.employeeCode} — ${e.fullName}` }))}
                />
                <SelectField
                  control={expForm.control}
                  name="amcContractId"
                  label="Linked AMC Contract"
                  options={(amcContractsQuery.data?.data ?? []).map((a) => ({
                    value: a.id,
                    label: `${a.contractNumber} — ${a.customerName}`,
                  }))}
                />
              </div>
              <TextInputField control={expForm.control} name="description" label="Description" required />
              <FileUploadField
                id="expense-bill-upload"
                label="Bill / Receipt Attachment"
                selectedFilename={billFileName}
                onFileSelect={(file) => {
                  if (!file) {
                    setBillFileName('');
                    expForm.setValue('attachmentMediaId', undefined);
                    return;
                  }
                  setBillFileName(file.name);
                  void uploadFileViaSignedCloudinaryWithProgress({
                    file,
                    category: 'finance_document',
                    relatedEntityType: 'expense',
                    relatedEntityId: editingExp?.id ?? '00000000-0000-4000-8000-000000000000',
                  })
                    .then((asset) => expForm.setValue('attachmentMediaId', asset.id))
                    .catch((err) => toast.error('Attachment upload failed', err instanceof Error ? err.message : 'Upload failed'));
                }}
              />
              {!editingExp && (
                <CheckboxField control={expForm.control} name="submitForApproval" label="Submit immediately for approval (uncheck to save as Draft)" />
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createExp.isPending}>Submit Expense</Button>
              </DialogFooter>
            </form>
          ) : (
            <form className="space-y-4" onSubmit={catForm.handleSubmit((data) => createCat.mutate(data))}>
              <TextInputField control={catForm.control} name="code" label="Category Code (Uppercase)" required placeholder="TRAVEL" />
              <TextInputField control={catForm.control} name="name" label="Category Name" required placeholder="Field Site Conveyance" />
              <TextInputField control={catForm.control} name="description" label="Description" />
              <CheckboxField control={catForm.control} name="isActive" label="Active Category" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createCat.isPending}>Save Category</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(cancellingExp)} onOpenChange={(o) => !o && setCancellingExp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Expense {cancellingExp?.expenseNumber}</DialogTitle>
            <DialogDescription>Provide an audit reason for cancelling this expense.</DialogDescription>
          </DialogHeader>
          <textarea
            className="w-full rounded-md border bg-background p-2.5 text-sm"
            rows={3}
            placeholder="Reason for cancellation (required)"
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCancellingExp(null)}>Close</Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelReason.trim().length < 3 || cancelExp.isPending}
              onClick={() => cancellingExp && cancelExp.mutate({ id: cancellingExp.id, reason: cancelReason })}
            >
              Confirm Cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingExp)}
        onOpenChange={(o) => !o && setViewingExp(null)}
        title={viewingExp ? `Expense ${viewingExp.expenseNumber}` : 'Expense Voucher'}
        subtitle={viewingExp ? `${viewingExp.categoryName} • ${viewingExp.expenseDate}` : undefined}
        badge={
          viewingExp ? (
            <Badge variant={EXP_BADGE[viewingExp.status]}>{formatStatusLabel(viewingExp.status)}</Badge>
          ) : null
        }
        sections={
          viewingExp
            ? [
                {
                  title: 'Voucher Details',
                  fields: [
                    { label: 'Vendor / Payee', value: viewingExp.vendorName },
                    { label: 'Claim Type', value: formatStatusLabel(viewingExp.expenseType || 'standard') },
                    { label: 'Base Amount', value: formatInr(viewingExp.amount) },
                    { label: 'GST', value: formatInr(viewingExp.gstAmount || 0) },
                    { label: 'Total Amount', value: formatInr(viewingExp.totalAmount || viewingExp.amount) },
                    { label: 'Bill # / Dup Alert', value: `${viewingExp.billNumber || '—'} ${viewingExp.duplicateFlag ? '(DUPLICATE WARNING)' : ''}` },
                    { label: 'Department', value: viewingExp.departmentName || '—' },
                    { label: 'Employee', value: viewingExp.employeeName || '—' },
                    { label: 'Description', value: viewingExp.description, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <RecordDetailDialog
        open={Boolean(viewingCat)}
        onOpenChange={(o) => !o && setViewingCat(null)}
        title={viewingCat?.name ?? 'Expense Category'}
        subtitle={viewingCat ? `Code: ${viewingCat.code}` : undefined}
        sections={
          viewingCat
            ? [
                {
                  title: 'Category Information',
                  fields: [
                    { label: 'Code', value: viewingCat.code },
                    { label: 'Status', value: viewingCat.isActive ? 'Active' : 'Inactive' },
                    { label: 'Description', value: viewingCat.description, span: 2 },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteExpState.target)}
        onOpenChange={(o) => !o && deleteExpState.setTarget(null)}
        entityName="expense"
        recordLabel={deleteExpState.target?.expenseNumber}
        isLoading={deleteExpState.isDeleting}
        onConfirm={deleteExpState.confirm}
      />
      <ConfirmDeleteDialog
        open={Boolean(deleteCatState.target)}
        onOpenChange={(o) => !o && deleteCatState.setTarget(null)}
        entityName="expense category"
        recordLabel={deleteCatState.target?.name}
        isLoading={deleteCatState.isDeleting}
        onConfirm={deleteCatState.confirm}
      />
    </div>
  );
}
