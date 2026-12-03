import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createItemCategorySchema,
  createUnitSchema,
  createWarehouseSchema,
  INVENTORY_WAREHOUSE_TYPES,
  type CreateItemCategoryInput,
  type CreateUnitInput,
  type CreateWarehouseInput,
  type EmployeeItem,
  type ItemCategoryItem,
  type UnitItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, SelectField, TextInputField } from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { useConfirmDeleteState } from '@/components/shared/useCrudHelpers';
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

export type InventorySetupMode = 'categories' | 'units' | 'warehouses';

export function InventorySetupPage({ mode }: { mode: InventorySetupMode }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);
  const [editingCat, setEditingCat] = React.useState<ItemCategoryItem | null>(null);
  const [editingUnit, setEditingUnit] = React.useState<UnitItem | null>(null);
  const [editingWh, setEditingWh] = React.useState<WarehouseItem | null>(null);
  const [viewingSetup, setViewingSetup] = React.useState<{ title: string; fields: Array<{ label: string; value: string }> } | null>(null);
  const deleteCatState = useConfirmDeleteState<ItemCategoryItem>({
    buildUrl: (r) => `/inventory/categories/${r.id}`,
    invalidateKeys: [['inventory', 'categories']],
    successTitle: 'Category deleted',
  });
  const deleteUnitState = useConfirmDeleteState<UnitItem>({
    buildUrl: (r) => `/inventory/units/${r.id}`,
    invalidateKeys: [['inventory', 'units']],
    successTitle: 'Unit deleted',
  });
  const deleteWhState = useConfirmDeleteState<WarehouseItem>({
    buildUrl: (r) => `/inventory/warehouses/${r.id}`,
    invalidateKeys: [['inventory', 'warehouses']],
    successTitle: 'Warehouse deleted',
  });

  const categoriesQuery = useQuery({
    queryKey: ['inventory', 'categories'],
    queryFn: () => apiGet<ItemCategoryItem[]>('/inventory/categories'),
    enabled: mode === 'categories',
  });

  const unitsQuery = useQuery({
    queryKey: ['inventory', 'units'],
    queryFn: () => apiGet<UnitItem[]>('/inventory/units'),
    enabled: mode === 'units',
  });

  const warehousesQuery = useQuery({
    queryKey: ['inventory', 'warehouses'],
    queryFn: () => apiGet<WarehouseItem[]>('/inventory/warehouses'),
    enabled: mode === 'warehouses',
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees-wh'],
    queryFn: () => apiGet<EmployeeItem[]>('/employees', { pageSize: 200 }),
    enabled: mode === 'warehouses' && open,
  });

  const categoryForm = useForm<CreateItemCategoryInput>({
    resolver: zodResolver(createItemCategorySchema) as unknown as Resolver<CreateItemCategoryInput>,
    defaultValues: { code: '', name: '', parentId: null, description: '', sortOrder: 100, isActive: true },
  });

  const unitForm = useForm<CreateUnitInput>({
    resolver: zodResolver(createUnitSchema),
    defaultValues: { code: '', name: '' },
  });

  const warehouseForm = useForm<CreateWarehouseInput>({
    resolver: zodResolver(createWarehouseSchema) as unknown as Resolver<CreateWarehouseInput>,
    defaultValues: {
      code: '',
      name: '',
      warehouseType: 'main',
      location: '',
      contactPerson: '',
      contactNumber: '',
      managerEmployeeId: null,
      description: '',
      isActive: true,
    },
  });

  const createCategory = useMutation({
    mutationFn: (payload: CreateItemCategoryInput) =>
      editingCat
        ? apiPatch(`/inventory/categories/${editingCat.id}`, payload)
        : apiPost('/inventory/categories', payload),
    onSuccess: () => {
      toast.success(editingCat ? 'Category updated' : 'Category added');
      setOpen(false);
      setEditingCat(null);
      categoryForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'categories'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createUnit = useMutation({
    mutationFn: (payload: CreateUnitInput) =>
      editingUnit
        ? apiPatch(`/inventory/units/${editingUnit.id}`, payload)
        : apiPost('/inventory/units', payload),
    onSuccess: () => {
      toast.success(editingUnit ? 'Unit updated' : 'Unit added');
      setOpen(false);
      setEditingUnit(null);
      unitForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'units'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const createWarehouse = useMutation({
    mutationFn: (payload: CreateWarehouseInput) =>
      editingWh
        ? apiPatch(`/inventory/warehouses/${editingWh.id}`, payload)
        : apiPost('/inventory/warehouses', payload),
    onSuccess: () => {
      toast.success(editingWh ? 'Warehouse updated' : 'Warehouse added');
      setOpen(false);
      setEditingWh(null);
      warehouseForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'warehouses'] });
    },
    onError: (err) => toast.error('Save failed', err.message),
  });

  const categoryColumns: DataTableColumn<ItemCategoryItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Category Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'description', header: 'Description', exportValue: (r) => r.description ?? '', render: (r) => r.description || '—' },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  const unitColumns: DataTableColumn<UnitItem>[] = [
    { key: 'code', header: 'Unit Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Unit Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
  ];

  const warehouseColumns: DataTableColumn<WarehouseItem>[] = [
    { key: 'code', header: 'Code', exportValue: (r) => r.code, render: (r) => <span className="font-mono text-xs font-semibold">{r.code}</span> },
    { key: 'name', header: 'Warehouse Name', exportValue: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'location', header: 'Location', exportValue: (r) => r.location ?? '', render: (r) => r.location || '—' },
    { key: 'isActive', header: 'Status', exportValue: (r) => (r.isActive ? 'Active' : 'Inactive'), render: (r) => <Badge variant={r.isActive ? 'success' : 'secondary'}>{r.isActive ? 'Active' : 'Inactive'}</Badge> },
  ];

  const meta = {
    categories: {
      title: 'Item Categories',
      desc: 'Organize elevator traction motors, guide rails, controllers, doors, and electrical spares.',
      btn: 'Add Category',
    },
    units: {
      title: 'Units of Measure',
      desc: 'Configure measurement units such as PCS, MTR, KG, BOX, and SET.',
      btn: 'Add Unit',
    },
    warehouses: {
      title: 'Warehouses',
      desc: 'Manage central stores, regional depots, and technician van stock locations.',
      btn: 'Add Warehouse',
    },
  }[mode];

  return (
    <div className="space-y-6">
      <PageHeader
        title={meta.title}
        description={meta.desc}
        actions={
          hasPermission('inventory.write') ? (
            <Button type="button" onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {meta.btn}
            </Button>
          ) : null
        }
      />

      {mode === 'categories' ? (
        <DataTable
          data={categoriesQuery.data?.data ?? []}
          columns={categoryColumns}
          isLoading={categoriesQuery.isLoading}
          isError={categoriesQuery.isError}
          errorMessage={categoriesQuery.error?.message}
          onRetry={() => void categoriesQuery.refetch()}
          onRefresh={() => void categoriesQuery.refetch()}
          crudActions={{
            onView: (r) =>
              setViewingSetup({
                title: r.name,
                fields: [
                  { label: 'Code', value: r.code },
                  { label: 'Description', value: r.description || '—' },
                  { label: 'Status', value: r.isActive ? 'Active' : 'Inactive' },
                ],
              }),
            onEdit: (r) => {
              setEditingCat(r);
              categoryForm.reset({
                code: r.code,
                name: r.name,
                description: r.description ?? '',
                isActive: r.isActive,
              });
              setOpen(true);
            },
            canEdit: hasPermission('inventory.write'),
            onDelete: (r) => deleteCatState.setTarget(r),
            canDelete: hasPermission('inventory.write'),
          }}
          exportFilename="revotek-inventory-categories"
          emptyTitle="No categories configured"
        />
      ) : mode === 'units' ? (
        <DataTable
          data={unitsQuery.data?.data ?? []}
          columns={unitColumns}
          isLoading={unitsQuery.isLoading}
          isError={unitsQuery.isError}
          errorMessage={unitsQuery.error?.message}
          onRetry={() => void unitsQuery.refetch()}
          onRefresh={() => void unitsQuery.refetch()}
          crudActions={{
            onView: (r) =>
              setViewingSetup({
                title: r.name,
                fields: [
                  { label: 'Code', value: r.code },
                  { label: 'Name', value: r.name },
                ],
              }),
            onEdit: (r) => {
              setEditingUnit(r);
              unitForm.reset({ code: r.code, name: r.name });
              setOpen(true);
            },
            canEdit: hasPermission('inventory.write'),
            onDelete: (r) => deleteUnitState.setTarget(r),
            canDelete: hasPermission('inventory.write'),
          }}
          exportFilename="revotek-inventory-units"
          emptyTitle="No units configured"
        />
      ) : (
        <DataTable
          data={warehousesQuery.data?.data ?? []}
          columns={warehouseColumns}
          isLoading={warehousesQuery.isLoading}
          isError={warehousesQuery.isError}
          errorMessage={warehousesQuery.error?.message}
          onRetry={() => void warehousesQuery.refetch()}
          onRefresh={() => void warehousesQuery.refetch()}
          crudActions={{
            onView: (r) =>
              setViewingSetup({
                title: r.name,
                fields: [
                  { label: 'Code', value: r.code },
                  { label: 'Location', value: r.location || '—' },
                  { label: 'Status', value: r.isActive ? 'Active' : 'Inactive' },
                ],
              }),
            onEdit: (r) => {
              setEditingWh(r);
              warehouseForm.reset({
                code: r.code,
                name: r.name,
                location: r.location ?? '',
                isActive: r.isActive,
              });
              setOpen(true);
            },
            canEdit: hasPermission('inventory.write'),
            onDelete: (r) => deleteWhState.setTarget(r),
            canDelete: hasPermission('inventory.write'),
          }}
          exportFilename="revotek-inventory-warehouses"
          emptyTitle="No warehouses configured"
        />
      )}

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setEditingCat(null);
            setEditingUnit(null);
            setEditingWh(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{meta.btn}</DialogTitle>
            <DialogDescription>{meta.desc}</DialogDescription>
          </DialogHeader>

          {mode === 'categories' ? (
            <form
              className="space-y-4"
              onSubmit={categoryForm.handleSubmit((data) => createCategory.mutate(data))}
            >
              <TextInputField control={categoryForm.control} name="code" label="Category Code (Uppercase)" required placeholder="MOTORS" />
              <TextInputField control={categoryForm.control} name="name" label="Category Name" required placeholder="Traction Motors" />
              <TextInputField control={categoryForm.control} name="description" label="Description" />
              <CheckboxField control={categoryForm.control} name="isActive" label="Active Category" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createCategory.isPending}>Save Category</Button>
              </DialogFooter>
            </form>
          ) : mode === 'units' ? (
            <form
              className="space-y-4"
              onSubmit={unitForm.handleSubmit((data) => createUnit.mutate(data))}
            >
              <TextInputField control={unitForm.control} name="code" label="Unit Code (Uppercase)" required placeholder="PCS" />
              <TextInputField control={unitForm.control} name="name" label="Unit Name" required placeholder="Pieces" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createUnit.isPending}>Save Unit</Button>
              </DialogFooter>
            </form>
          ) : (
            <form
              className="space-y-4"
              onSubmit={warehouseForm.handleSubmit((data) =>
                createWarehouse.mutate({
                  ...data,
                  managerEmployeeId: data.managerEmployeeId || null,
                }),
              )}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={warehouseForm.control} name="code" label="Warehouse Code (Uppercase)" required placeholder="BLR-MAIN" />
                <SelectField
                  control={warehouseForm.control}
                  name="warehouseType"
                  label="Warehouse Type"
                  options={INVENTORY_WAREHOUSE_TYPES.map((t) => ({
                    value: t,
                    label: t.replace(/_/g, ' ').toUpperCase(),
                  }))}
                />
              </div>
              <TextInputField control={warehouseForm.control} name="name" label="Warehouse Name" required placeholder="Bengaluru Central Store" />
              <TextInputField control={warehouseForm.control} name="location" label="Location / Address" />
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={warehouseForm.control} name="contactPerson" label="Storekeeper / Contact" />
                <TextInputField control={warehouseForm.control} name="contactNumber" label="Contact Phone" />
              </div>
              <SelectField
                control={warehouseForm.control}
                name="managerEmployeeId"
                label="Warehouse Manager (Optional)"
                options={(employeesQuery.data?.data ?? []).map((e) => ({
                  value: e.id,
                  label: `${e.employeeCode} - ${e.fullName}`,
                }))}
              />
              <CheckboxField control={warehouseForm.control} name="isActive" label="Active Warehouse" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createWarehouse.isPending}>Save Warehouse</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingSetup)}
        onOpenChange={(o) => !o && setViewingSetup(null)}
        title={viewingSetup?.title ?? 'Details'}
        sections={viewingSetup ? [{ title: 'Configuration Details', fields: viewingSetup.fields }] : []}
      />

      <ConfirmDeleteDialog
        open={Boolean(deleteCatState.target)}
        onOpenChange={(o) => !o && deleteCatState.setTarget(null)}
        entityName="item category"
        recordLabel={deleteCatState.target?.name}
        isLoading={deleteCatState.isDeleting}
        onConfirm={deleteCatState.confirm}
      />
      <ConfirmDeleteDialog
        open={Boolean(deleteUnitState.target)}
        onOpenChange={(o) => !o && deleteUnitState.setTarget(null)}
        entityName="unit"
        recordLabel={deleteUnitState.target?.name}
        isLoading={deleteUnitState.isDeleting}
        onConfirm={deleteUnitState.confirm}
      />
      <ConfirmDeleteDialog
        open={Boolean(deleteWhState.target)}
        onOpenChange={(o) => !o && deleteWhState.setTarget(null)}
        entityName="warehouse"
        recordLabel={deleteWhState.target?.name}
        isLoading={deleteWhState.isDeleting}
        onConfirm={deleteWhState.confirm}
      />
    </div>
  );
}
