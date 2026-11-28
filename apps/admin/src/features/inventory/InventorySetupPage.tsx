import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createItemCategorySchema,
  createUnitSchema,
  createWarehouseSchema,
  type CreateItemCategoryInput,
  type CreateUnitInput,
  type CreateWarehouseInput,
  type ItemCategoryItem,
  type UnitItem,
  type WarehouseItem,
} from '@revotek/shared';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { DataTable, type DataTableColumn } from '@/components/shared/DataTable';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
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

export type InventorySetupMode = 'categories' | 'units' | 'warehouses';

export function InventorySetupPage({ mode }: { mode: InventorySetupMode }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [open, setOpen] = React.useState(false);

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

  const categoryForm = useForm<CreateItemCategoryInput>({
    resolver: zodResolver(createItemCategorySchema),
    defaultValues: { code: '', name: '', description: '', isActive: true },
  });

  const unitForm = useForm<CreateUnitInput>({
    resolver: zodResolver(createUnitSchema),
    defaultValues: { code: '', name: '' },
  });

  const warehouseForm = useForm<CreateWarehouseInput>({
    resolver: zodResolver(createWarehouseSchema),
    defaultValues: { code: '', name: '', location: '', isActive: true },
  });

  const createCategory = useMutation({
    mutationFn: (payload: CreateItemCategoryInput) => apiPost('/inventory/categories', payload),
    onSuccess: () => {
      toast.success('Category added');
      setOpen(false);
      categoryForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'categories'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const createUnit = useMutation({
    mutationFn: (payload: CreateUnitInput) => apiPost('/inventory/units', payload),
    onSuccess: () => {
      toast.success('Unit added');
      setOpen(false);
      unitForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'units'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
  });

  const createWarehouse = useMutation({
    mutationFn: (payload: CreateWarehouseInput) => apiPost('/inventory/warehouses', payload),
    onSuccess: () => {
      toast.success('Warehouse added');
      setOpen(false);
      warehouseForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['inventory', 'warehouses'] });
    },
    onError: (err) => toast.error('Creation failed', err.message),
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
          exportFilename="revotek-inventory-warehouses"
          emptyTitle="No warehouses configured"
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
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
              onSubmit={warehouseForm.handleSubmit((data) => createWarehouse.mutate(data))}
            >
              <TextInputField control={warehouseForm.control} name="code" label="Warehouse Code (Uppercase)" required placeholder="BLR-MAIN" />
              <TextInputField control={warehouseForm.control} name="name" label="Warehouse Name" required placeholder="Bengaluru Central Store" />
              <TextInputField control={warehouseForm.control} name="location" label="Location / Address" />
              <CheckboxField control={warehouseForm.control} name="isActive" label="Active Warehouse" />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={createWarehouse.isPending}>Save Warehouse</Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
