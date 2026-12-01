import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminResetPasswordSchema,
  APP_CONSTANTS,
  createUserInputSchema,
  updateUserInputSchema,
  type AdminResetPasswordInput,
  type CreateUserInput,
  type RoleListItem,
  type UpdateUserInput,
  type UserListItem,
} from '@revotek/shared';
import { Plus, UserPlus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
} from '@/components/shared/DataTable';
import {
  CheckboxField,
  SelectField,
  TextInputField,
} from '@/components/shared/FormFields';
import { RecordDetailDialog } from '@/components/shared/RecordDetailDialog';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { apiGet, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

const STATUS_BADGE_MAP: Record<UserListItem['status'], 'success' | 'secondary' | 'destructive'> = {
  active: 'success',
  inactive: 'secondary',
  locked: 'destructive',
};

export function UsersManagementPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission, user: currentUser } = useAuth();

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

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserListItem | null>(null);
  const [resetUser, setResetUser] = React.useState<UserListItem | null>(null);
  const [archivingUser, setArchivingUser] = React.useState<UserListItem | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', queryState],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<UserListItem[]>(
        '/users',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status: queryState.status,
          sortBy: queryState.sortBy,
          sortOrder: queryState.sortOrder,
        },
        { signal },
      ),
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiGet<RoleListItem[]>('/roles'),
  });

  const roles = rolesQuery.data?.data ?? [];

  const createForm = useForm<CreateUserInput>({
    resolver: zodResolver(createUserInputSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      password: '',
      status: 'active',
      mustChangePassword: true,
      roleIds: [],
    },
  });

  const editForm = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserInputSchema),
    defaultValues: {
      fullName: '',
      phone: '',
      status: 'active',
      mustChangePassword: false,
      roleIds: [],
    },
  });

  const resetForm = useForm<AdminResetPasswordInput>({
    resolver: zodResolver(adminResetPasswordSchema),
    defaultValues: {
      newPassword: '',
      mustChangePassword: true,
    },
  });

  React.useEffect(() => {
    if (editingUser) {
      editForm.reset({
        fullName: editingUser.fullName,
        phone: editingUser.phone ?? '',
        status: editingUser.status,
        mustChangePassword: editingUser.mustChangePassword,
        roleIds: editingUser.roles.map((r) => r.id),
      });
    }
  }, [editingUser, editForm]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateUserInput) => apiPost<UserListItem, CreateUserInput>('/users', payload),
    onSuccess: () => {
      toast.success('User created', 'New user account has been created.');
      setCreateOpen(false);
      createForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      toast.error('Failed to create user', err.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: UpdateUserInput }) =>
      apiPatch<UserListItem, UpdateUserInput>(`/users/${userId}`, payload),
    onSuccess: () => {
      toast.success('User updated', 'User profile and roles saved.');
      setEditingUser(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      toast.error('Failed to update user', err.message);
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: AdminResetPasswordInput }) =>
      apiPost<{ passwordReset: boolean }, AdminResetPasswordInput>(
        `/users/${userId}/reset-password`,
        payload,
      ),
    onSuccess: () => {
      toast.success('Password reset', 'Active sessions have been revoked for this user.');
      setResetUser(null);
      resetForm.reset();
    },
    onError: (err) => {
      toast.error('Password reset failed', err.message);
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (userId: string) => apiPost<{ archived: boolean }>(`/users/${userId}/archive`),
    onSuccess: () => {
      toast.success('User archived', 'Account deactivated and active sessions revoked.');
      setArchivingUser(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      toast.error('Archive failed', err.message);
    },
  });

  const columns: DataTableColumn<UserListItem>[] = [
    {
      key: 'fullName',
      header: 'Full Name',
      sortable: true,
      exportValue: (row) => row.fullName,
      render: (row) => (
        <div>
          <p className="font-medium text-foreground">{row.fullName}</p>
          <p className="text-xs text-muted-foreground">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      exportValue: (row) => row.phone ?? '',
      render: (row) => row.phone || '—',
    },
    {
      key: 'roles',
      header: 'Roles',
      exportValue: (row) => row.roles.map((r) => r.name).join(', '),
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((role) => (
            <Badge key={role.id} variant="outline">
              {role.name}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      exportValue: (row) => row.status,
      render: (row) => (
        <Badge variant={STATUS_BADGE_MAP[row.status]}>
          {row.status.charAt(0).toUpperCase() + row.status.slice(1)}
        </Badge>
      ),
    },
    {
      key: 'lastLoginAt',
      header: 'Last Login',
      sortable: true,
      exportValue: (row) => (row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleString() : 'Never'),
      render: (row) =>
        row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleDateString() : 'Never',
    },
  ];

  const [viewingUser, setViewingUser] = React.useState<UserListItem | null>(null);

  const toggleRoleInForm = (
    currentIds: string[] | undefined,
    roleId: string,
    onChange: (next: string[]) => void,
  ) => {
    const list = currentIds ?? [];
    if (list.includes(roleId)) {
      onChange(list.filter((id) => id !== roleId));
    } else {
      onChange([...list, roleId]);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description="Manage ERP user accounts, role assignments, and account access status."
        actions={
          hasPermission('users.create') ? (
            <Button type="button" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add User
            </Button>
          ) : null
        }
      />

      <DataTable
        data={usersQuery.data?.data ?? []}
        columns={columns}
        isLoading={usersQuery.isLoading}
        isFetching={usersQuery.isFetching}
        isError={usersQuery.isError}
        errorMessage={usersQuery.error?.message}
        onRetry={() => void usersQuery.refetch()}
        onRefresh={() => void usersQuery.refetch()}
        searchPlaceholder="Search name, email, or phone..."
        statusOptions={[
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
          { label: 'Locked', value: 'locked' },
        ]}
        exportFilename="revotek-users"
        canExport={hasPermission('users.export')}
        crudActions={{
          onView: (row) => setViewingUser(row),
          onEdit: (row) => setEditingUser(row),
          canEdit: hasPermission('users.update'),
          onDelete: (row) => setArchivingUser(row),
          canDelete: hasPermission('users.delete'),
          deleteDisabled: (row) => row.id === currentUser?.id,
          deleteTooltip: (row) =>
            row.id === currentUser?.id ? 'You cannot archive your own account' : 'Archive User',
          extraActions: hasPermission('users.update')
            ? [
                {
                  label: 'Reset Password',
                  onClick: (row) => setResetUser(row),
                },
              ]
            : [],
        }}
        totalItems={usersQuery.data?.meta.pagination?.totalItems ?? 0}
        queryState={queryState}
        onQueryChange={setQueryState}
        emptyTitle="No users found"
        emptyDescription="No user accounts match the current filters."
        emptyAction={
          hasPermission('users.create') ? (
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Create First User
            </Button>
          ) : null
        }
      />

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create User Account</DialogTitle>
            <DialogDescription>
              Assign one or more Revotek ERP roles to grant module access.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={createForm.handleSubmit((vals) => createMutation.mutate(vals))}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField
                control={createForm.control}
                name="fullName"
                label="Full Name"
                required
              />
              <TextInputField
                control={createForm.control}
                name="email"
                label="Email Address"
                type="email"
                required
              />
              <TextInputField control={createForm.control} name="phone" label="Phone" />
              <TextInputField
                control={createForm.control}
                name="password"
                label="Initial Password"
                type="password"
                required
                helperText="Min 8 chars with uppercase, lowercase, and number."
              />
              <SelectField
                control={createForm.control}
                name="status"
                label="Status"
                options={[
                  { label: 'Active', value: 'active' },
                  { label: 'Inactive', value: 'inactive' },
                ]}
              />
              <CheckboxField
                control={createForm.control}
                name="mustChangePassword"
                label="Require password change on first login"
              />
            </div>

            <div className="space-y-2">
              <Label>
                Assigned Roles <span className="text-destructive">*</span>
              </Label>
              <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">
                {roles.map((role) => {
                  const selected = createForm.watch('roleIds').includes(role.id);
                  return (
                    <label key={role.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={selected}
                        onCheckedChange={() =>
                          toggleRoleInForm(createForm.getValues('roleIds'), role.id, (next) =>
                            createForm.setValue('roleIds', next, { shouldValidate: true }),
                          )
                        }
                      />
                      <span>{role.name}</span>
                    </label>
                  );
                })}
              </div>
              {createForm.formState.errors.roleIds ? (
                <p className="text-xs text-destructive">
                  {createForm.formState.errors.roleIds.message}
                </p>
              ) : null}
            </div>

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
                {createMutation.isPending ? 'Creating...' : 'Create User'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Dialog */}
      <Dialog open={Boolean(editingUser)} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit User: {editingUser?.fullName}</DialogTitle>
            <DialogDescription>{editingUser?.email}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={editForm.handleSubmit((vals) => {
              if (!editingUser) return;
              updateMutation.mutate({ userId: editingUser.id, payload: vals });
            })}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInputField control={editForm.control} name="fullName" label="Full Name" required />
              <TextInputField control={editForm.control} name="phone" label="Phone" />
              <SelectField
                control={editForm.control}
                name="status"
                label="Account Status"
                options={[
                  { label: 'Active', value: 'active' },
                  { label: 'Inactive', value: 'inactive' },
                  { label: 'Locked', value: 'locked' },
                ]}
              />
              <CheckboxField
                control={editForm.control}
                name="mustChangePassword"
                label="Require password change"
              />
            </div>

            <div className="space-y-2">
              <Label>Assigned Roles</Label>
              <div className="grid max-h-40 gap-2 overflow-y-auto rounded-md border border-border p-3 sm:grid-cols-2">
                {roles.map((role) => {
                  const selected = (editForm.watch('roleIds') ?? []).includes(role.id);
                  return (
                    <label key={role.id} className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={selected}
                        onCheckedChange={() =>
                          toggleRoleInForm(editForm.getValues('roleIds'), role.id, (next) =>
                            editForm.setValue('roleIds', next, { shouldValidate: true }),
                          )
                        }
                      />
                      <span>{role.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingUser(null)}
                disabled={updateMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={Boolean(resetUser)} onOpenChange={(open) => !open && setResetUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Password</DialogTitle>
            <DialogDescription>
              Set a new password for {resetUser?.fullName}. Active sessions will be revoked.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={resetForm.handleSubmit((vals) => {
              if (!resetUser) return;
              resetPasswordMutation.mutate({ userId: resetUser.id, payload: vals });
            })}
            className="space-y-4"
          >
            <TextInputField
              control={resetForm.control}
              name="newPassword"
              label="New Password"
              type="password"
              required
            />
            <CheckboxField
              control={resetForm.control}
              name="mustChangePassword"
              label="Require password change on next login"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetUser(null)}
                disabled={resetPasswordMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={resetPasswordMutation.isPending}>
                {resetPasswordMutation.isPending ? 'Resetting...' : 'Reset Password'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecordDetailDialog
        open={Boolean(viewingUser)}
        onOpenChange={(open) => !open && setViewingUser(null)}
        title={viewingUser?.fullName ?? 'User Account'}
        subtitle={viewingUser?.email}
        badge={
          viewingUser ? (
            <Badge variant={STATUS_BADGE_MAP[viewingUser.status]}>
              {viewingUser.status.toUpperCase()}
            </Badge>
          ) : null
        }
        sections={
          viewingUser
            ? [
                {
                  title: 'Account Summary',
                  fields: [
                    { label: 'Full Name', value: viewingUser.fullName },
                    { label: 'Email', value: viewingUser.email },
                    { label: 'Phone', value: viewingUser.phone },
                    { label: 'Status', value: viewingUser.status },
                    {
                      label: 'Assigned Roles',
                      value: viewingUser.roles.map((r) => r.name).join(', ') || 'None',
                      span: 2,
                    },
                    {
                      label: 'Last Login',
                      value: viewingUser.lastLoginAt
                        ? new Date(viewingUser.lastLoginAt).toLocaleString()
                        : 'Never',
                    },
                    {
                      label: 'Password Reset Required',
                      value: viewingUser.mustChangePassword ? 'Yes' : 'No',
                    },
                  ],
                },
              ]
            : []
        }
      />

      <ConfirmDeleteDialog
        open={Boolean(archivingUser)}
        onOpenChange={(open) => !open && setArchivingUser(null)}
        entityName="user account"
        recordLabel={archivingUser ? `${archivingUser.fullName} (${archivingUser.email})` : undefined}
        description={`Archiving ${archivingUser?.fullName ?? 'this user'} immediately revokes access and active sessions while preserving audit logs. Please review before proceeding.`}
        isLoading={archiveMutation.isPending}
        onConfirm={() => {
          if (archivingUser) {
            archiveMutation.mutate(archivingUser.id);
          }
        }}
      />
    </div>
  );
}
