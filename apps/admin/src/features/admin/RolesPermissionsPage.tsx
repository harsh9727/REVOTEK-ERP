import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRoleInputSchema,
  duplicateRoleInputSchema,
  type CreateRoleInput,
  type DuplicateRoleInput,
  type PermissionItem,
  type RoleDetailResponse,
  type RoleListItem,
  type UpdateRoleInput,
} from '@revotek/shared';
import {
  CheckSquare,
  Copy,
  Edit3,
  Plus,
  Save,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  XSquare,
} from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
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
import { Input } from '@/components/ui/input';
import { apiDelete, apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { cn } from '@/lib/utils';

export function RolesPermissionsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const [selectedRoleId, setSelectedRoleId] = React.useState<string | null>(null);
  const [draftPermissionIds, setDraftPermissionIds] = React.useState<string[]>([]);
  const [permSearch, setPermSearch] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [duplicateOpen, setDuplicateOpen] = React.useState(false);
  const [editMetaOpen, setEditMetaOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiGet<RoleListItem[]>('/roles'),
  });

  const permissionsQuery = useQuery({
    queryKey: ['roles', 'permissions'],
    queryFn: () => apiGet<PermissionItem[]>('/roles/permissions'),
  });

  const roleDetailQuery = useQuery({
    queryKey: ['roles', 'detail', selectedRoleId],
    enabled: Boolean(selectedRoleId),
    queryFn: () => apiGet<RoleDetailResponse>(`/roles/${selectedRoleId}`),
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
    const query = permSearch.trim().toLowerCase();
    const groups = new Map<string, PermissionItem[]>();
    for (const perm of permissions) {
      if (
        query &&
        !perm.code.toLowerCase().includes(query) &&
        !perm.module.toLowerCase().includes(query) &&
        !(perm.description ?? '').toLowerCase().includes(query)
      ) {
        continue;
      }
      const list = groups.get(perm.module) ?? [];
      list.push(perm);
      groups.set(perm.module, list);
    }
    return Array.from(groups.entries());
  }, [permissions, permSearch]);

  const createForm = useForm<CreateRoleInput>({
    resolver: zodResolver(createRoleInputSchema) as Resolver<CreateRoleInput>,
    defaultValues: {
      code: '',
      name: '',
      description: '',
      hierarchyLevel: 10,
      permissionIds: [],
    },
  });

  const duplicateForm = useForm<DuplicateRoleInput>({
    resolver: zodResolver(duplicateRoleInputSchema) as Resolver<DuplicateRoleInput>,
    defaultValues: {
      code: '',
      name: '',
      description: '',
    },
  });

  const [editName, setEditName] = React.useState('');
  const [editDescription, setEditDescription] = React.useState('');

  React.useEffect(() => {
    if (editMetaOpen && selectedRole) {
      setEditName(selectedRole.name);
      setEditDescription(selectedRole.description ?? '');
    }
  }, [editMetaOpen, selectedRole]);

  React.useEffect(() => {
    if (duplicateOpen && selectedRole) {
      duplicateForm.reset({
        code: `${selectedRole.code}_copy`,
        name: `${selectedRole.name} (Copy)`,
        description: selectedRole.description ?? '',
      });
    }
  }, [duplicateOpen, selectedRole, duplicateForm]);

  const invalidateRoles = () => {
    void queryClient.invalidateQueries({ queryKey: ['roles'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateRoleInput) => apiPost<RoleListItem, CreateRoleInput>('/roles', payload),
    onSuccess: (res) => {
      toast.success('Role created', `Role "${res.data.name}" created.`);
      setCreateOpen(false);
      createForm.reset();
      setSelectedRoleId(res.data.id);
      invalidateRoles();
    },
    onError: (err) => toast.error('Failed to create role', err.message),
  });

  const duplicateMutation = useMutation({
    mutationFn: ({ roleId, payload }: { roleId: string; payload: DuplicateRoleInput }) =>
      apiPost<RoleListItem, DuplicateRoleInput>(`/roles/${roleId}/duplicate`, payload),
    onSuccess: (res) => {
      toast.success('Role cloned', `Created "${res.data.name}" with copied permissions.`);
      setDuplicateOpen(false);
      setSelectedRoleId(res.data.id);
      invalidateRoles();
    },
    onError: (err) => toast.error('Failed to clone role', err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ roleId, payload }: { roleId: string; payload: UpdateRoleInput }) =>
      apiPatch<RoleListItem, UpdateRoleInput>(`/roles/${roleId}`, payload),
    onSuccess: () => {
      toast.success('Role saved', 'Role configuration updated successfully.');
      setEditMetaOpen(false);
      invalidateRoles();
    },
    onError: (err) => toast.error('Failed to update role', err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) => apiDelete(`/roles/${roleId}`),
    onSuccess: () => {
      toast.success('Role deleted', 'Custom role removed from active directory.');
      setDeleteOpen(false);
      setSelectedRoleId(null);
      invalidateRoles();
    },
    onError: (err) => toast.error('Cannot delete role', err.message),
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
  const canCreateRoles = hasPermission('roles.create');
  const canDeleteRoles = hasPermission('roles.delete');
  const isSuperAdminRole = selectedRole?.code === 'ceo_super_admin';

  const togglePermission = (permissionId: string) => {
    if (!canEditRoles || isSuperAdminRole) return;
    setDraftPermissionIds((prev) =>
      prev.includes(permissionId)
        ? prev.filter((id) => id !== permissionId)
        : [...prev, permissionId],
    );
  };

  const setModulePermissions = (perms: PermissionItem[], enable: boolean) => {
    if (!canEditRoles || isSuperAdminRole) return;
    const ids = perms.map((p) => p.id);
    setDraftPermissionIds((prev) => {
      if (enable) {
        return Array.from(new Set([...prev, ...ids]));
      }
      const removeSet = new Set(ids);
      return prev.filter((id) => !removeSet.has(id));
    });
  };

  const assignedUsers = roleDetailQuery.data?.data?.assignedUsers ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Configure role-based access control, clone templates, inspect assigned users, and review sensitive permissions."
        actions={
          canCreateRoles ? (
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
                    {role.userCount} user{role.userCount === 1 ? '' : 's'} • {role.permissionIds.length} perms
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {role.isSystem ? <Badge variant="secondary">System</Badge> : <Badge variant="outline">Custom</Badge>}
                </div>
              </button>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                  {selectedRole?.name ?? 'Select a role'}
                  {selectedRole?.hierarchyLevel !== undefined ? (
                    <Badge variant="outline" className="text-[11px] font-mono">
                      L{selectedRole.hierarchyLevel}
                    </Badge>
                  ) : null}
                </CardTitle>
                <CardDescription className="mt-1">
                  {selectedRole?.description || 'Module-level CRUD, approval, and export permissions.'}
                </CardDescription>
              </div>

              {selectedRole ? (
                <div className="flex flex-wrap gap-2">
                  {canCreateRoles ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDuplicateOpen(true)}
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Clone
                    </Button>
                  ) : null}
                  {canEditRoles && !isSuperAdminRole ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditMetaOpen(true)}
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Info
                    </Button>
                  ) : null}
                  {canDeleteRoles && !selectedRole.isSystem ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      disabled={selectedRole.userCount > 0}
                      title={
                        selectedRole.userCount > 0
                          ? 'Unassign users before deleting this role'
                          : 'Delete custom role'
                      }
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  ) : null}
                  {canEditRoles ? (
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
                      <Save className="h-3.5 w-3.5" aria-hidden="true" />
                      {updateMutation.isPending ? 'Saving...' : 'Save Permissions'}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-4">
              {isSuperAdminRole ? (
                <p className="rounded-md border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  CEO / Super Admin retains full system permissions and cannot be restricted.
                </p>
              ) : null}

              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={permSearch}
                  onChange={(e) => setPermSearch(e.target.value)}
                  placeholder="Filter permissions by module, code, or description..."
                  className="pl-9"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {groupedPermissions.map(([moduleName, perms]) => (
                  <div key={moduleName} className="rounded-md border border-border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                        {moduleName.replace(/_/g, ' ')}
                      </p>
                      {canEditRoles && !isSuperAdminRole ? (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px]"
                            onClick={() => setModulePermissions(perms, true)}
                          >
                            <CheckSquare className="mr-1 h-3 w-3" aria-hidden="true" />
                            All
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-1.5 text-[11px]"
                            onClick={() => setModulePermissions(perms, false)}
                          >
                            <XSquare className="mr-1 h-3 w-3" aria-hidden="true" />
                            None
                          </Button>
                        </div>
                      ) : null}
                    </div>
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
                              <span className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                                {perm.code}
                                {perm.isSensitive ? (
                                  <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                                    Sensitive
                                  </Badge>
                                ) : null}
                              </span>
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

          {selectedRole ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                  Assigned Users ({assignedUsers.length})
                </CardTitle>
                <CardDescription>
                  Active user accounts mapped to {selectedRole.name}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {roleDetailQuery.isLoading ? (
                  <p className="text-xs text-muted-foreground">Loading assigned users...</p>
                ) : assignedUsers.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No active users currently hold this role.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {assignedUsers.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{u.fullName}</p>
                          <p className="truncate text-muted-foreground">
                            {u.email}
                            {u.departmentName ? ` • ${u.departmentName}` : ''}
                          </p>
                        </div>
                        <Badge variant={u.status === 'active' ? 'success' : 'secondary'}>
                          {u.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>

      {/* Create Role Dialog */}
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
            <TextareaField control={createForm.control} name="description" label="Description" />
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

      {/* Clone Role Dialog */}
      <Dialog open={duplicateOpen} onOpenChange={setDuplicateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clone Role: {selectedRole?.name}</DialogTitle>
            <DialogDescription>
              Create a new custom role inheriting permissions from {selectedRole?.name}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={duplicateForm.handleSubmit((vals) => {
              if (!selectedRole) return;
              duplicateMutation.mutate({ roleId: selectedRole.id, payload: vals });
            })}
            className="space-y-4"
          >
            <TextInputField
              control={duplicateForm.control}
              name="name"
              label="New Role Name"
              required
            />
            <TextInputField
              control={duplicateForm.control}
              name="code"
              label="New Role Code"
              required
            />
            <TextareaField
              control={duplicateForm.control}
              name="description"
              label="Description"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDuplicateOpen(false)}
                disabled={duplicateMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={duplicateMutation.isPending}>
                {duplicateMutation.isPending ? 'Cloning...' : 'Clone Role'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Role Metadata Dialog */}
      <Dialog open={editMetaOpen} onOpenChange={setEditMetaOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Role Details</DialogTitle>
            <DialogDescription>
              Update display name and description for {selectedRole?.name}.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!selectedRole || editName.trim().length < 2) return;
              updateMutation.mutate({
                roleId: selectedRole.id,
                payload: { name: editName.trim(), description: editDescription.trim() || null },
              });
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="role-edit-name" className="text-sm font-medium">
                Role Name
              </label>
              <Input
                id="role-edit-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="role-edit-desc" className="text-sm font-medium">
                Description
              </label>
              <Input
                id="role-edit-desc"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditMetaOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Details'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        entityName="custom role"
        recordLabel={selectedRole?.name}
        description={`Delete custom role "${selectedRole?.name ?? ''}"? Only unused custom roles can be removed.`}
        isLoading={deleteMutation.isPending}
        onConfirm={() => {
          if (selectedRole) deleteMutation.mutate(selectedRole.id);
        }}
      />
    </div>
  );
}
