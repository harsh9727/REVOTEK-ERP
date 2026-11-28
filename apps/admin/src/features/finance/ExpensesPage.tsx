import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExpenseCategorySchema,
  createExpenseSchema,
  type CreateExpenseCategoryInput,
  type CreateExpenseInput,
  type ExpenseCategoryItem,
  type ExpenseItem,
  type ExpenseStatus,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn, type DataTableRowAction } from '@/components/shared/DataTable';
import { CheckboxField, DatePickerField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

const EXP_BADGE: Record<ExpenseStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

export function ExpensesPage({ mode }: { mode: 'expenses' | 'categories' }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

  const expensesQuery = useQuery({
    queryKey: ['finance', 'expenses'],
    queryFn: () => apiGet<ExpenseItem[]>('/finance/expenses'),
    enabled: mode === 'expenses',
  });

  const categoriesQuery = useQuery({
    queryKey: ['finance', 'expense-categories'],
    queryFn: () => apiGet<ExpenseCategoryItem[]>('/finance/expense-categories'),
  });

  const categories = React.useMemo(() => categoriesQuery.data?.data ?? [], [categoriesQuery.data]);
  const today = new Date().toISOString().slice(0, 10);

  const expForm = useForm<CreateExpenseInput>({
    resolver: zodResolver(createExpenseSchema),
    defaultValues: { categoryId: '', expenseDate: today, vendorName: '', amount: 0, description: '' },
  });

  const catForm = useForm<CreateExpenseCategoryInput>({
    resolver: zodResolver(createExpenseCategorySchema),
    defaultValues: { code: '', name: '', description: '', isActive: true },
  });

  const createExp = useMutation({
    mutationFn: (payload: CreateExpenseInput) => apiPost('/finance/expenses', payload),
    onSuccess: () => {
      toast.success('Expense recorded');
      setOpen(false);
      expForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const createCat = useMutation({
    mutationFn: (payload: CreateExpenseCategoryInput) => apiPost('/finance/expense-categories', payload),
    onSuccess: () => {
      toast.success('Expense category saved');
      setOpen(false);
      catForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['finance', 'expense-categories'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const decideExp = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'approved' | 'rejected' }) =>
      apiPatch(`/finance/expenses/${id}/decision`, { status }),
    onSuccess: () => {
      toast.success('Expense status updated');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
    },
    onError: (err) => toast.error('Action failed', err.message),
  });

  const expColumns: DataTableColumn<ExpenseItem>[] = [
    { key: 'expenseNumber', header: 'Expense #', exportValue: (r) => r.expenseNumber, render: (r) => <span className="font-mono text-xs font-semibold">{r.expenseNumber}</span> },
    { key: 'expenseDate', header: 'Date', exportValue: (r) => r.expenseDate, render: (r) => <span className="font-mono text-xs">{r.expenseDate}</span> },
    { key: 'categoryName', header: 'Category', exportValue: (r) => r.categoryName, render: (r) => r.categoryName },
    { key: 'vendorName', header: 'Payee / Vendor', exportValue: (r) => r.vendorName, render: (r) => r.vendorName },
    { key: 'amount', header: 'Amount', exportValue: (r) => r.amount, render: (r) => <span className="font-mono text-xs font-semibold">₹{Number(r.amount).toLocaleString('en-IN')}</span> },
    { key: 'status', header: 'Status', exportValue: (r) => r.status, render: (r) => <Badge variant={EXP_BADGE[r.status]}>{r.status.toUpperCase()}</Badge> },
  ];

  const catColumns: DataTableColumn<ExpenseCategoryItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Category Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'description', header: 'Description', exportValue: (r) => r.description ?? '', render: (r) => r.description || '—' },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  const rowActions: DataTableRowAction<ExpenseItem>[] = hasPermission('expenses.approve')
    ? [
        {
          label: 'Approve Expense',
          disabled: (r) => r.status !== 'pending',
          onClick: (r) => decideExp.mutate({ id: r.id, status: 'approved' }),
        },
        {
          label: 'Reject Expense',
          destructive: true,
          disabled: (r) => r.status !== 'pending',
          onClick: (r) => decideExp.mutate({ id: r.id, status: 'rejected' }),
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={mode === 'expenses' ? 'Expenses' : 'Expense Categories'}
        description={
          mode === 'expenses'
            ? 'Record site travel, crane hire, office utilities, and tool expenses with approval control.'
            : 'Manage chart-of-accounts expense categories.'
        }
        actions={
          hasPermission('expenses.approve') ? (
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
          exportFilename="revotek-expenses"
          rowActions={rowActions}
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
          exportFilename="revotek-expense-categories"
          emptyTitle="No expense categories"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{mode === 'expenses' ? 'Submit Expense Voucher' : 'Create Expense Category'}</DialogTitle>
            <DialogDescription>
              {mode === 'expenses' ? 'Log operational expense for approval.' : 'Add an accounting expense category.'}
            </DialogDescription>
          </DialogHeader>
          {mode === 'expenses' ? (
            <form className="space-y-4" onSubmit={expForm.handleSubmit((data) => createExp.mutate(data))}>
              <SelectField
                control={expForm.control}
                name="categoryId"
                label="Category"
                required
                options={categories.filter((c) => c.isActive).map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <DatePickerField control={expForm.control} name="expenseDate" label="Expense Date" required />
                <TextInputField control={expForm.control} name="amount" label="Amount (INR)" type="number" required />
              </div>
              <TextInputField control={expForm.control} name="vendorName" label="Vendor / Payee" required />
              <TextInputField control={expForm.control} name="description" label="Description" required />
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
    </div>
  );
}
