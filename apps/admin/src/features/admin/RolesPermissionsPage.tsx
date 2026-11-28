import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRoleInputSchema,
  type CreateRoleInput,
  type PermissionItem,
  type RoleListItem,
  type UpdateRoleInput,
} from '@revotek/shared';
import { Plus, Save, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { TextareaField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { cn } from '@/lib/utils';

export function RolesPermissionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [selectedRoleId, setSelectedRoleId] = React.useState<string | null>(null);
  const [draftPermissionIds, setDraftPermissionIds] = React.useState<string[]>([]);
  const [createOpen, setCreateOpen] = React.useState(false);

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiGet<RoleListItem[]>('/roles'),
  });

  const permissionsQuery = useQuery({
    queryKey: ['roles', 'permissions'],
    queryFn: () => apiGet<PermissionItem[]>('/roles/permissions'),
  });

  const roles = React.useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data]);
  const permissions = React.useMemo(
    () => permissionsQuery.data?.data ?? [],
    [permissionsQuery.data],
  );

  React.useEffect(() => {
    if (!selectedRoleId && roles.length > 0) {
      const first = roles[0];
      if (first) {
        setSelectedRoleId(first.id);
        setDraftPermissionIds(first.permissionIds);
      }
    }
  }, [roles, selectedRoleId]);

  const selectedRole = React.useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );

  React.useEffect(() => {
    if (selectedRole) {
      setDraftPermissionIds(selectedRole.permissionIds);
    }
  }, [selectedRole]);

  const groupedPermissions = React.useMemo(() => {
    const groups = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      const list = groups.get(perm.module) ?? [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return Array.from(groups.entries());
  }, [permissions]);

  const createForm = useForm<CreateRoleInput>({
    resolver: zodResolver(createRoleInputSchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      permissionIds: [],
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateRoleInput) => apiPost<RoleListItem, CreateRoleInput>('/roles', payload),
    onSuccess: (res) => {
      toast.success('Role created', `Role "${res.data.name}" created.`);
      setCreateOpen(false);
      createForm.reset();
      setSelectedRoleId(res.data.id);
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) => {
      toast.error('Failed to create role', err.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ roleId, payload }: { roleId: string; payload: UpdateRoleInput }) =>
      apiPatch<RoleListItem, UpdateRoleInput>(`/roles/${roleId}`, payload),
    onSuccess: () => {
      toast.success('Permissions saved', 'Role permissions updated successfully.');
      void queryClient.invalidateQueries({ queryKey: ['roles'] });
    },
    onError: (err) => {
      toast.error('Failed to update role', err.message);
    },
  });

  if (rolesQuery.isLoading || permissionsQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (rolesQuery.isError || permissionsQuery.isError) {
    return (
      <ErrorState
        message={rolesQuery.error?.message || permissionsQuery.error?.message || 'Failed to load RBAC configuration.'}
        onRetry={() => {
          void rolesQuery.refetch();
          void permissionsQuery.refetch();
        }}
      />
    );
  }

  const canEditRoles = hasPermission('roles.update');
  const isSuperAdminRole = selectedRole?.code === 'ceo_super_admin';

  const togglePermission = (permissionId: string) => {
    if (!canEditRoles || isSuperAdminRole) return;
    setDraftPermissionIds((prev) =>
      prev.includes(permissionId)
        ? prev.filter((id) => id !== permissionId)
        : [...prev, permissionId],
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Configure role-based access control across all Revotek Elevators ERP modules."
        actions={
          hasPermission('roles.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Custom Role
            </Button>
          ) : null
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-base">ERP Roles</CardTitle>
            <CardDescription>{roles.length} configured roles</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {roles.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => setSelectedRoleId(role.id)}
                className={cn(
                  'flex w-full items-center justify-between rounded-md border px-3 py-2.5 text-left transition-colors',
                  selectedRoleId === role.id
                    ? 'border-primary bg-primary/5 text-foreground'
                    : 'border-transparent hover:bg-muted',
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{role.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {role.userCount} user{role.userCount === 1 ? '' : 's'}
                  </p>
                </div>
                {role.isSystem ? <Badge variant="secondary">System</Badge> : null}
              </button>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                {selectedRole?.name ?? 'Select a role'}
              </CardTitle>
              <CardDescription className="mt-1">
                {selectedRole?.description || 'Module-level CRUD, approval, and export permissions.'}
              </CardDescription>
            </div>

            {canEditRoles && selectedRole ? (
              <Button
                type="button"
                size="sm"
                disabled={updateMutation.isPending || isSuperAdminRole}
                onClick={() =>
                  updateMutation.mutate({
                    roleId: selectedRole.id,
                    payload: { permissionIds: draftPermissionIds },
                  })
                }
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                {updateMutation.isPending ? 'Saving...' : 'Save Permissions'}
              </Button>
            ) : null}
          </CardHeader>

          <CardContent className="space-y-4">
            {isSuperAdminRole ? (
              <p className="rounded-md border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                CEO / Super Admin retains full system permissions and cannot be restricted.
              </p>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              {groupedPermissions.map(([moduleName, perms]) => (
                <div key={moduleName} className="rounded-md border border-border p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-primary">
                    {moduleName.replace(/_/g, ' ')}
                  </p>
                  <div className="space-y-2">
                    {perms.map((perm) => {
                      const checked = isSuperAdminRole || draftPermissionIds.includes(perm.id);
                      return (
                        <label
                          key={perm.id}
                          className="flex items-start gap-2 text-xs cursor-pointer"
                        >
                          <Checkbox
                            checked={checked}
                            disabled={!canEditRoles || isSuperAdminRole}
                            onCheckedChange={() => togglePermission(perm.id)}
                          />
                          <span className="leading-tight">
                            <span className="font-medium text-foreground">{perm.code}</span>
                            {perm.description ? (
                              <span className="block text-muted-foreground">
                                {perm.description}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Custom Role</DialogTitle>
            <DialogDescription>
              Define a new role code and assign permissions after creation.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))}
            className="space-y-4"
          >
            <TextInputField
              control={createForm.control}
              name="name"
              label="Role Name"
              placeholder="e.g. Regional Branch Lead"
              required
            />
            <TextInputField
              control={createForm.control}
              name="code"
              label="Role Code"
              placeholder="e.g. regional_branch_lead"
              required
              helperText="Lowercase letters, numbers, and underscores only."
            />
            <TextareaField
              control={createForm.control}
              name="description"
              label="Description"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={createMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create Role'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
