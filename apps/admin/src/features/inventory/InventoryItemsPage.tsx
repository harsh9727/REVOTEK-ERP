import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createInventoryItemSchema,
  INVENTORY_TRACKING_TYPES,
  type CreateInventoryItemInput,
  type InventoryItemRecord,
  type ItemCategoryItem,
  type UnitItem,
  type WarehouseItem,
} from '@revotek/shared';
import { AlertTriangle, Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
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
import { formatStatusLabel, hasAnyPerm } from './inventory-helpers';
import { InventoryItemDetailDialog } from './InventoryItemDetailDialog';

interface SupplierLookup {
  id: string;
  supplierCode: string;
  companyName: string;
}

export function InventoryItemsPage({ lowStockOnly = false }: { lowStockOnly?: boolean }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<InventoryItemRecord | null>(null);
  const [detailItemId, setDetailItemId] = React.useState<string | null>(null);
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

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    enabled: open && !editing,
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
  });

  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers-lookup'],
    enabled: open,
    queryFn: () => apiGet<SupplierLookup[]>('/purchases/suppliers'),
  });

  const categories = React.useMemo(
    () => (categoriesQuery.data?.data ?? []).filter((c) => c.isActive),
    [categoriesQuery.data],
  );
  const units = React.useMemo(() => unitsQuery.data?.data ?? [], [unitsQuery.data]);
  const warehouses = React.useMemo(
    () => (warehousesQuery.data?.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const suppliers = React.useMemo(() => suppliersQuery.data?.data ?? [], [suppliersQuery.data]);

  const form = useForm<CreateInventoryItemInput>({
    resolver: zodResolver(createInventoryItemSchema) as unknown as Resolver<CreateInventoryItemInput>,
    defaultValues: {
      sku: '',
      name: '',
      categoryId: '',
      unitId: '',
      brand: '',
      modelNumber: '',
      hsnCode: '',
      gstRatePercent: 18,
      minStock: 0,
      maxStock: 0,
      reorderLevel: 5,
      openingStock: 0,
      openingWarehouseId: null,
      unitCost: 0,
      sellingPrice: null,
      preferredSupplierId: null,
      warrantyMonths: 0,
      trackingType: 'quantity',
      description: '',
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
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const canWrite = hasAnyPerm(hasPermission, ['inventory.write', 'inventory.items.manage', 'inventory.create']);

  const columns: DataTableColumn<InventoryItemRecord>[] = [
    {
      key: 'sku',
      header: 'SKU',
      exportValue: (r) => r.sku,
      render: (r) => (
        <button
          type="button"
          className="font-mono text-xs font-semibold text-primary hover:underline"
          onClick={() => setDetailItemId(r.id)}
        >
          {r.sku}
        </button>
      ),
    },
    {
      key: 'name',
      header: 'Item / Material',
      exportValue: (r) => r.name,
      render: (r) => (
        <div>
          <p className="font-medium">{r.name}</p>
          {(r.brand || r.modelNumber) && (
            <p className="text-xs text-muted-foreground">
              {[r.brand, r.modelNumber].filter(Boolean).join(' • ')}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'categoryName',
      header: 'Category',
      exportValue: (r) => r.categoryName,
      render: (r) => (
        <div>
          <p>{r.categoryName}</p>
          {r.trackingType && r.trackingType !== 'quantity' && (
            <p className="text-xs text-muted-foreground">{formatStatusLabel(r.trackingType)}</p>
          )}
        </div>
      ),
    },
    {
      key: 'totalOnHand',
      header: 'On Hand',
      exportValue: (r) => `${r.totalOnHand} ${r.unitCode}`,
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold">
            {r.totalOnHand} {r.unitCode}
          </span>
          {typeof r.totalAvailable === 'number' && r.totalAvailable !== r.totalOnHand && (
            <p className="font-mono text-xs text-muted-foreground">Avail: {r.totalAvailable}</p>
          )}
        </div>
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
            : 'Manage elevator installation and maintenance SKUs, HSN/GST, serial tracking, and reorder thresholds.'
        }
        actions={
          !lowStockOnly && canWrite ? (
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
        searchPlaceholder="Search SKU, item name, brand, category..."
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
          onView: (r) => setDetailItemId(r.id),
          onEdit: (r) => {
            setEditing(r);
            form.reset({
              sku: r.sku,
              name: r.name,
              categoryId: r.categoryId,
              unitId: r.unitId,
              brand: r.brand ?? '',
              modelNumber: r.modelNumber ?? '',
              hsnCode: r.hsnCode ?? '',
              gstRatePercent: Number(r.gstRatePercent ?? 18),
              minStock: Number(r.minStock ?? 0),
              maxStock: Number(r.maxStock ?? 0),
              reorderLevel: Number(r.reorderLevel),
              unitCost: Number(r.unitCost),
              sellingPrice: r.sellingPrice ? Number(r.sellingPrice) : null,
              preferredSupplierId: r.preferredSupplierId ?? null,
              warrantyMonths: r.warrantyMonths ?? 0,
              trackingType: r.trackingType ?? 'quantity',
              isActive: r.isActive,
            });
            setOpen(true);
          },
          canEdit: canWrite,
          onDelete: (r) => deleteState.setTarget(r),
          canDelete: canWrite,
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
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.sku}` : 'Create Inventory Item'}</DialogTitle>
            <DialogDescription>
              Register an elevator spare part, cable, controller, or consumable SKU.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={form.handleSubmit((data) =>
              createMutation.mutate({
                ...data,
                openingWarehouseId: data.openingWarehouseId || null,
                preferredSupplierId: data.preferredSupplierId || null,
              }),
            )}
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField
                control={form.control}
                name="sku"
                label="SKU (Blank = Auto)"
                placeholder="SKU-0001"
              />
              <div className="sm:col-span-2">
                <TextInputField control={form.control} name="name" label="Item Name" required />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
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
              <SelectField
                control={form.control}
                name="trackingType"
                label="Tracking Mode"
                options={INVENTORY_TRACKING_TYPES.map((t) => ({
                  value: t,
                  label: formatStatusLabel(t),
                }))}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <TextInputField control={form.control} name="brand" label="Brand" />
              <TextInputField control={form.control} name="modelNumber" label="Model #" />
              <TextInputField control={form.control} name="hsnCode" label="HSN Code" />
              <TextInputField control={form.control} name="gstRatePercent" label="GST (%)" type="number" />
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <TextInputField control={form.control} name="minStock" label="Min Stock" type="number" />
              <TextInputField control={form.control} name="reorderLevel" label="Reorder Level" type="number" required />
              <TextInputField control={form.control} name="maxStock" label="Max Stock" type="number" />
              <TextInputField control={form.control} name="warrantyMonths" label="Warranty (Mo)" type="number" />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="unitCost" label="Purchase / Unit Cost (INR)" type="number" required />
              <TextInputField control={form.control} name="sellingPrice" label="Selling / Billing Price" type="number" />
              <SelectField
                control={form.control}
                name="preferredSupplierId"
                label="Preferred Supplier"
                options={suppliers.map((s) => ({
                  value: s.id,
                  label: `${s.supplierCode} - ${s.companyName}`,
                }))}
              />
            </div>

            {!editing && (
              <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                <TextInputField
                  control={form.control}
                  name="openingStock"
                  label="Opening Stock Qty"
                  type="number"
                />
                <SelectField
                  control={form.control}
                  name="openingWarehouseId"
                  label="Opening Stock Warehouse"
                  options={warehouses.map((w) => ({ value: w.id, label: `${w.code} - ${w.name}` }))}
                />
              </div>
            )}

            <TextInputField control={form.control} name="description" label="Technical Specification / Notes" />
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

      <InventoryItemDetailDialog
        itemId={detailItemId}
        open={Boolean(detailItemId)}
        onOpenChange={(o) => !o && setDetailItemId(null)}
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
