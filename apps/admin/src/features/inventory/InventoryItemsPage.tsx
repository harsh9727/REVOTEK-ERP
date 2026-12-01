import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInventoryItemSchema,
  type CreateInventoryItemInput,
  type InventoryItemRecord,
  type ItemCategoryItem,
  type UnitItem,
} from '@revotek/shared';
import { AlertTriangle, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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

export function InventoryItemsPage({ lowStockOnly = false }: { lowStockOnly?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<InventoryItemRecord | null>(null);
  const [viewing, setViewing] = React.useState<InventoryItemRecord | null>(null);
  const handleRecordDownload = useRecordDownload();
  const deleteState = useConfirmDeleteState<InventoryItemRecord>({
    buildUrl: (r) => `/inventory/items/${r.id}`,
    invalidateKeys: [['inventory', 'items']],
    successTitle: 'Item deleted',
  });

  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    categoryId: 'all',
    isActive: 'all',
    lowStockOnly: lowStockOnly ? 'true' : 'all',
  });

  const itemsQuery = useQuery({
    queryKey: ['inventory', 'items', { lowStockOnly }, filterValues],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<InventoryItemRecord[]>(
        '/inventory/items',
        {
          categoryId:
            typeof filterValues.categoryId === 'string' && filterValues.categoryId !== 'all'
              ? filterValues.categoryId
              : undefined,
          isActive:
            typeof filterValues.isActive === 'string' && filterValues.isActive !== 'all'
              ? filterValues.isActive
              : undefined,
          lowStockOnly: lowStockOnly || filterValues.lowStockOnly === 'true' ? true : undefined,
        },
        { signal },
      ),
  });

  const categoriesQuery = useQuery({
    queryKey: ['inventory', 'categories'],
    queryFn: () => apiGet<ItemCategoryItem[]>('/inventory/categories'),
  });

  const unitsQuery = useQuery({
    queryKey: ['inventory', 'units'],
    queryFn: () => apiGet<UnitItem[]>('/inventory/units'),
  });

  const categories = React.useMemo(
    () => (categoriesQuery.data?.data ?? []).filter((c) => c.isActive),
    [categoriesQuery.data],
  );
  const units = React.useMemo(() => unitsQuery.data?.data ?? [], [unitsQuery.data]);

  const form = useForm<CreateInventoryItemInput>({
    resolver: zodResolver(createInventoryItemSchema),
    defaultValues: {
      name: '',
      categoryId: '',
      unitId: '',
      reorderLevel: 5,
      unitCost: 0,
      isActive: true,
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateInventoryItemInput) =>
      editing
        ? apiPatch(`/inventory/items/${editing.id}`, payload)
        : apiPost('/inventory/items', payload),
    onSuccess: () => {
      toast.success(editing ? 'Inventory item updated' : 'Inventory item created');
      setOpen(false);
      setEditing(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'items'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const columns: DataTableColumn<InventoryItemRecord>[] = [
    {
      key: 'sku',
      header: 'SKU',
      exportValue: (r) => r.sku,
      render: (r) => <span className="font-mono text-xs font-semibold">{r.sku}</span>,
    },
    {
      key: 'name',
      header: 'Item / Material',
      exportValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'categoryName',
      header: 'Category',
      exportValue: (r) => r.categoryName,
      render: (r) => r.categoryName,
    },
    {
      key: 'totalOnHand',
      header: 'On Hand',
      exportValue: (r) => `${r.totalOnHand} ${r.unitCode}`,
      render: (r) => (
        <span className="font-mono text-xs font-semibold">
          {r.totalOnHand} {r.unitCode}
        </span>
      ),
    },
    {
      key: 'reorderLevel',
      header: 'Reorder Level',
      exportValue: (r) => r.reorderLevel,
      render: (r) => <span className="font-mono text-xs">{r.reorderLevel}</span>,
    },
    {
      key: 'unitCost',
      header: 'Unit Cost (INR)',
      exportValue: (r) => r.unitCost,
      render: (r) => (
        <span className="font-mono text-xs">
          ₹{Number(r.unitCost).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: 'isLowStock',
      header: 'Stock Health',
      exportValue: (r) => (r.isLowStock ? 'Low Stock' : 'Healthy'),
      render: (r) =>
        r.isLowStock ? (
          <Badge variant="destructive" className="gap-1">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Low Stock
          </Badge>
        ) : (
          <Badge variant="success">Healthy</Badge>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={lowStockOnly ? 'Low Stock Alerts' : 'Items / Materials'}
        description={
          lowStockOnly
            ? 'Elevator spare parts, ropes, motors, and controllers at or below reorder threshold.'
            : 'Manage elevator installation and maintenance SKUs, categories, and reorder thresholds.'
        }
        actions={
          !lowStockOnly && hasPermission('inventory.write') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Item SKU
            </Button>
          ) : null
        }
      />

      <DataTable
        data={itemsQuery.data?.data ?? []}
        columns={columns}
        isLoading={itemsQuery.isLoading}
        isFetching={itemsQuery.isFetching}
        isError={itemsQuery.isError}
        errorMessage={itemsQuery.error?.message}
        onRetry={() => void itemsQuery.refetch()}
        onRefresh={() => void itemsQuery.refetch()}
        searchPlaceholder="Search SKU, item name, or category..."
        filterConfig={
          [
            {
              key: 'categoryId',
              label: 'Category',
              type: 'select',
              allLabel: 'All Categories',
              options: categories.map((c) => ({ value: c.id, label: c.name })),
            },
            {
              key: 'isActive',
              label: 'Active Item',
              type: 'boolean',
              allLabel: 'All Items',
            },
            ...(!lowStockOnly
              ? ([
                  {
                    key: 'lowStockOnly',
                    label: 'Low Stock Only',
                    type: 'boolean',
                    allLabel: 'All Stock Levels',
                  },
                ] satisfies FilterFieldConfig[])
              : []),
          ] satisfies FilterFieldConfig[]
        }
        filterValues={filterValues}
        onFilterValuesChange={setFilterValues}
        crudActions={{
          onView: (r) => setViewing(r),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              name: r.name,
              categoryId: r.categoryId,
              unitId: r.unitId,
              reorderLevel: Number(r.reorderLevel),
              unitCost: Number(r.unitCost),
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: hasPermission('inventory.write'),
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: hasPermission('inventory.write'),
          onDownload: (r, format) =>
            handleRecordDownload('inventory_item', r.id, format, `${r.sku}_Inventory_Item`),
          canDownload: hasPermission('inventory.read'),
        }}
        exportFilename={lowStockOnly ? 'revotek-low-stock-alerts' : 'revotek-inventory-items'}
        emptyTitle={lowStockOnly ? 'No low stock alerts' : 'No inventory items yet'}
        emptyDescription={
          lowStockOnly
            ? 'All active spare parts and materials are currently above their reorder levels.'
            : 'Create an inventory item SKU after configuring categories and units.'
        }
      />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.sku}` : 'Create Inventory Item'}</DialogTitle>
            <DialogDescription>
              Register an elevator spare part, cable, controller, or consumable SKU.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) => createMutation.mutate(data))}
          >
            <TextInputField control={form.control} name="name" label="Item Name" required />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                control={form.control}
                name="categoryId"
                label="Category"
                required
                options={categories.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))}
              />
              <SelectField
                control={form.control}
                name="unitId"
                label="Unit of Measure"
                required
                options={units.map((u) => ({ value: u.id, label: `${u.code} - ${u.name}` }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={form.control}
                name="reorderLevel"
                label="Reorder Level"
                type="number"
                required
              />
              <TextInputField
                control={form.control}
                name="unitCost"
                label="Standard Unit Cost (INR)"
                type="number"
                required
              />
            </div>
            <CheckboxField control={form.control} name="isActive" label="Active SKU" />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Saving...' : editing ? 'Save Changes' : 'Create Item'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewing)}
        onOpenChange={(o) => !o && setViewing(null)}
        title={viewing ? `${viewing.sku} — ${viewing.name}` : 'Inventory Item'}
        sections={
          viewing
            ? [
                {
                  title: 'Item & Stock Summary',
                  fields: [
                    { label: 'SKU', value: viewing.sku },
                    { label: 'Category', value: viewing.categoryName },
                    { label: 'Unit', value: viewing.unitCode },
                    { label: 'Total On Hand', value: String(viewing.totalOnHand) },
                    { label: 'Reorder Level', value: viewing.reorderLevel },
                    { label: 'Unit Cost', value: `INR ${Number(viewing.unitCost).toFixed(2)}` },
                    { label: 'Low Stock', value: viewing.isLowStock ? 'Yes' : 'No' },
                    { label: 'Status', value: viewing.isActive ? 'Active' : 'Inactive' },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteState.target)}
        onOpenChange={(o) => !o && deleteState.setTarget(null)}
        entityName="inventory item"
        recordLabel={deleteState.target?.name}
        isLoading={deleteState.isDeleting}
        onConfirm={deleteState.confirm}
      />
    </div>
  );
}
