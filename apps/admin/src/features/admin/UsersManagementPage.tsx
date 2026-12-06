import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  adminResetPasswordSchema,
  APP_CONSTANTS,
  createUserInputSchema,
  suspendUserInputSchema,
  updateUserInputSchema,
  type AdminResetPasswordInput,
  type AuditLogItem,
  type CreateUserInput,
  type LoginEventItem,
  type RoleListItem,
  type SuspendUserInput,
  type UpdateUserInput,
  type UserListItem,
  type UserSessionItem,
} from '@revotek/shared';
import { Download, Plus, ShieldOff, UserPlus } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { ConfirmDeleteDialog } from '@/components/shared/ConfirmDeleteDialog';
import {
  DataTable,
  type DataTableColumn,
  type DataTableQueryState,
  type FilterFieldConfig,
  type FilterValuesMap,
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
import { apiGet, apiGetBlob, apiPatch, apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

interface UnlinkedEmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  userId: string | null;
  departmentName: string | null;
  designationName: string | null;
}

interface DepartmentOption {
  id: string;
  name: string;
  code: string;
}

const STATUS_BADGE_MAP: Record<
  UserListItem['status'],
  'success' | 'secondary' | 'destructive' | 'warning' | 'outline'
> = {
  active: 'success',
  inactive: 'secondary',
  locked: 'destructive',
  suspended: 'warning',
  invited: 'outline',
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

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
  const [filterValues, setFilterValues] = React.useState<FilterValuesMap>({
    roleId: 'all',
    departmentId: 'all',
    includeArchived: false,
  });

  const [createOpen, setCreateOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<UserListItem | null>(null);
  const [resetUser, setResetUser] = React.useState<UserListItem | null>(null);
  const [suspendUser, setSuspendUser] = React.useState<UserListItem | null>(null);
  const [archivingUser, setArchivingUser] = React.useState<UserListItem | null>(null);
  const [viewingUser, setViewingUser] = React.useState<UserListItem | null>(null);
  const [exportingFormat, setExportingFormat] = React.useState<'csv' | 'xlsx' | null>(null);

  const selectedRoleId =
    typeof filterValues.roleId === 'string' && filterValues.roleId !== 'all'
      ? filterValues.roleId
      : undefined;
  const selectedDeptId =
    typeof filterValues.departmentId === 'string' && filterValues.departmentId !== 'all'
      ? filterValues.departmentId
      : undefined;
  const includeArchived = Boolean(filterValues.includeArchived);

  const usersQuery = useQuery({
    queryKey: ['users', queryState, selectedRoleId, selectedDeptId, includeArchived],
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      apiGet<UserListItem[]>(
        '/users',
        {
          page: queryState.page,
          pageSize: queryState.pageSize,
          search: queryState.search || undefined,
          status: queryState.status,
          roleId: selectedRoleId,
          departmentId: selectedDeptId,
          includeArchived,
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

  const departmentsQuery = useQuery({
    queryKey: ['hr', 'departments', 'filter-options'],
    enabled: hasPermission('departments.read'),
    queryFn: () => apiGet<DepartmentOption[]>('/hr/departments', { pageSize: 200 }),
  });

  const unlinkedEmployeesQuery = useQuery({
    queryKey: ['users', 'unlinked-employees'],
    enabled: (createOpen || Boolean(editingUser)) && (hasPermission('users.create') || hasPermission('users.update')),
    queryFn: () => apiGet<UnlinkedEmployeeOption[]>('/users/unlinked-employees'),
  });

  const userSessionsQuery = useQuery({
    queryKey: ['users', viewingUser?.id, 'sessions'],
    enabled: Boolean(viewingUser),
    queryFn: () => apiGet<UserSessionItem[]>(`/users/${viewingUser!.id}/sessions`),
  });

  const userLoginHistoryQuery = useQuery({
    queryKey: ['users', viewingUser?.id, 'login-history'],
    enabled: Boolean(viewingUser),
    queryFn: () => apiGet<LoginEventItem[]>(`/users/${viewingUser!.id}/login-history`),
  });

  const userActivityQuery = useQuery({
    queryKey: ['users', viewingUser?.id, 'activity'],
    enabled: Boolean(viewingUser),
    queryFn: () => apiGet<AuditLogItem[]>(`/users/${viewingUser!.id}/activity`),
  });

  const roles = rolesQuery.data?.data ?? [];
  const departments = departmentsQuery.data?.data ?? [];
  const unlinkedEmployees = unlinkedEmployeesQuery.data?.data ?? [];

  const filterConfig: FilterFieldConfig[] = React.useMemo(
    () => [
      {
        key: 'roleId',
        label: 'Assigned Role',
        type: 'select',
        options: [
          { label: 'All Roles', value: 'all' },
          ...roles.map((r) => ({ label: r.name, value: r.id })),
        ],
      },
      ...(departments.length > 0
        ? [
            {
              key: 'departmentId',
              label: 'Department',
              type: 'select' as const,
              options: [
                { label: 'All Departments', value: 'all' },
                ...departments.map((d) => ({ label: d.name, value: d.id })),
              ],
            },
          ]
        : []),
      {
        key: 'includeArchived',
        label: 'Include Archived Users',
        type: 'boolean',
      },
    ],
    [roles, departments],
  );

  const createForm = useForm<CreateUserInput>({
    resolver: zodResolver(createUserInputSchema) as Resolver<CreateUserInput>,
    defaultValues: {
      fullName: '',
      email: '',
      username: '',
      phone: '',
      password: '',
      status: 'active',
      mustChangePassword: true,
      roleIds: [],
      employeeId: null,
      sendInvitation: false,
    },
  });

  const editForm = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserInputSchema),
    defaultValues: {
      fullName: '',
      username: '',
      phone: '',
      status: 'active',
      mustChangePassword: false,
      roleIds: [],
      employeeId: null,
    },
  });

  const resetForm = useForm<AdminResetPasswordInput>({
    resolver: zodResolver(adminResetPasswordSchema),
    defaultValues: {
      newPassword: '',
      mustChangePassword: true,
    },
  });

  const suspendForm = useForm<SuspendUserInput>({
    resolver: zodResolver(suspendUserInputSchema),
    defaultValues: {
      reason: '',
    },
  });

  React.useEffect(() => {
    if (editingUser) {
      editForm.reset({
        fullName: editingUser.fullName,
        username: editingUser.username ?? '',
        phone: editingUser.phone ?? '',
        status: editingUser.status,
        mustChangePassword: editingUser.mustChangePassword,
        roleIds: editingUser.roles.map((r) => r.id),
        employeeId: editingUser.employeeId ?? null,
      });
    }
  }, [editingUser, editForm]);

  const invalidateUsers = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: CreateUserInput) => apiPost<UserListItem, CreateUserInput>('/users', payload),
    onSuccess: () => {
      toast.success('User created', 'New user account has been created.');
      setCreateOpen(false);
      createForm.reset();
      invalidateUsers();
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
      invalidateUsers();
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

  const unlockMutation = useMutation({
    mutationFn: (userId: string) => apiPost(`/users/${userId}/unlock`),
    onSuccess: () => {
      toast.success('Account unlocked', 'Failed login attempts cleared and account reactivated.');
      invalidateUsers();
    },
    onError: (err) => toast.error('Unlock failed', err.message),
  });

  const suspendMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: SuspendUserInput }) =>
      apiPost(`/users/${userId}/suspend`, payload),
    onSuccess: () => {
      toast.success('Account suspended', 'User suspended and active sessions revoked.');
      setSuspendUser(null);
      suspendForm.reset();
      invalidateUsers();
    },
    onError: (err) => toast.error('Suspension failed', err.message),
  });

  const reactivateMutation = useMutation({
    mutationFn: (userId: string) => apiPost(`/users/${userId}/reactivate`),
    onSuccess: () => {
      toast.success('Account reactivated', 'User status returned to active.');
      invalidateUsers();
    },
    onError: (err) => toast.error('Reactivation failed', err.message),
  });

  const restoreMutation = useMutation({
    mutationFn: (userId: string) => apiPost(`/users/${userId}/restore`),
    onSuccess: () => {
      toast.success('User restored', 'Archived user account has been restored.');
      invalidateUsers();
    },
    onError: (err) => toast.error('Restore failed', err.message),
  });

  const inviteMutation = useMutation({
    mutationFn: (userId: string) => apiPost<{ invited: boolean; emailSent: boolean }>(`/users/${userId}/invite`),
    onSuccess: (res) => {
      toast.success(
        'Invitation queued',
        res.data.emailSent
          ? 'Invitation email has been sent to the user.'
          : 'Invitation token recorded (SMTP not configured on this host).',
      );
      invalidateUsers();
    },
    onError: (err) => toast.error('Invitation failed', err.message),
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: (userId: string) => apiPost(`/users/${userId}/revoke-sessions`),
    onSuccess: () => {
      toast.success('Sessions revoked', 'All active sessions for this user have been terminated.');
      invalidateUsers();
    },
    onError: (err) => toast.error('Session revocation failed', err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: (userId: string) => apiPost<{ archived: boolean }>(`/users/${userId}/archive`),
    onSuccess: () => {
      toast.success('User archived', 'Account deactivated and active sessions revoked.');
      setArchivingUser(null);
      invalidateUsers();
    },
    onError: (err) => {
      toast.error('Archive failed', err.message);
    },
  });

  const handleServerExport = async (format: 'csv' | 'xlsx') => {
    try {
      setExportingFormat(format);
      const params = new URLSearchParams();
      params.set('format', format);
      if (queryState.search) params.set('search', queryState.search);
      if (queryState.status && queryState.status !== 'all') params.set('status', queryState.status);
      if (selectedRoleId) params.set('roleId', selectedRoleId);
      if (selectedDeptId) params.set('departmentId', selectedDeptId);
      const { blob, filename } = await apiGetBlob(`/users/export?${params.toString()}`);
      triggerBlobDownload(blob, filename ?? `revotek-users.${format}`);
      toast.success('Export ready', `Downloaded ${format.toUpperCase()} directory.`);
    } catch (err) {
      toast.error('Export failed', err instanceof Error ? err.message : 'Could not export users.');
    } finally {
      setExportingFormat(null);
    }
  };

  const columns: DataTableColumn<UserListItem>[] = [
    {
      key: 'fullName',
      header: 'Full Name',
      sortable: true,
      exportValue: (row) => row.fullName,
      render: (row) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-medium text-foreground">{row.fullName}</p>
            {row.employeeCode ? (
              <Badge variant="outline" className="text-[10px] font-mono">
                {row.employeeCode}
              </Badge>
            ) : null}
            {row.deletedAt ? (
              <Badge variant="destructive" className="text-[10px]">
                Archived
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {row.email}
            {row.username ? ` (@${row.username})` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'departmentName',
      header: 'Department / Title',
      exportValue: (row) =>
        [row.departmentName, row.designationName].filter(Boolean).join(' - ') || '—',
      render: (row) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{row.departmentName || '—'}</p>
          <p className="text-muted-foreground">{row.designationName || 'Standalone Account'}</p>
        </div>
      ),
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
        <div className="space-y-1">
          <Badge variant={STATUS_BADGE_MAP[row.status]}>
            {row.status.charAt(0).toUpperCase() + row.status.slice(1)}
          </Badge>
          {row.activeSessionCount ? (
            <p className="text-[11px] text-muted-foreground">
              {row.activeSessionCount} active session{row.activeSessionCount > 1 ? 's' : ''}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'lastLoginAt',
      header: 'Last Login',
      sortable: true,
      exportValue: (row) => (row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleString() : 'Never'),
      render: (row) => (
        <div className="text-xs">
          <p>{row.lastLoginAt ? new Date(row.lastLoginAt).toLocaleDateString() : 'Never'}</p>
          {row.phone ? <p className="text-muted-foreground">{row.phone}</p> : null}
        </div>
      ),
    },
  ];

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

  const editEmployeeOptions = React.useMemo(() => {
    const opts = [
      { label: 'None (Standalone ERP User)', value: '__none__' },
      ...unlinkedEmployees.map((emp) => ({
        label: `${emp.employeeCode} — ${emp.fullName}${emp.departmentName ? ` (${emp.departmentName})` : ''}`,
        value: emp.id,
      })),
    ];
    if (
      editingUser?.employeeId &&
      !unlinkedEmployees.some((emp) => emp.id === editingUser.employeeId)
    ) {
      opts.push({
        label: `${editingUser.employeeCode ?? 'LINKED'} — ${editingUser.fullName} (Currently linked)`,
        value: editingUser.employeeId,
      });
    }
    return opts;
  }, [unlinkedEmployees, editingUser]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="User Management"
        description="Manage ERP user accounts, employee links, role assignments, sessions, and account lifecycle."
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
        searchPlaceholder="Search name, email, username, or phone..."
        statusOptions={[
          { label: 'Active', value: 'active' },
          { label: 'Inactive', value: 'inactive' },
          { label: 'Locked', value: 'locked' },
          { label: 'Suspended', value: 'suspended' },
          { label: 'Invited', value: 'invited' },
        ]}
        filterConfig={filterConfig}
        filterValues={filterValues}
        onFilterValuesChange={(next) => {
          setFilterValues(next);
          setQueryState((prev) => ({ ...prev, page: 1 }));
        }}
        canExport={false}
        toolbarActions={
          hasPermission('users.export') ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exportingFormat !== null}
                onClick={() => void handleServerExport('xlsx')}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {exportingFormat === 'xlsx' ? 'Exporting...' : 'Excel'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exportingFormat !== null}
                onClick={() => void handleServerExport('csv')}
              >
                {exportingFormat === 'csv' ? 'Exporting...' : 'CSV'}
              </Button>
            </div>
          ) : null
        }
        crudActions={{
          onView: (row) => setViewingUser(row),
          onEdit: (row) => setEditingUser(row),
          canEdit: hasPermission('users.update'),
          onDelete: (row) => setArchivingUser(row),
          canDelete: hasPermission('users.delete'),
          deleteDisabled: (row) => row.id === currentUser?.id || Boolean(row.deletedAt),
          deleteTooltip: (row) =>
            row.id === currentUser?.id
              ? 'You cannot archive your own account'
              : row.deletedAt
                ? 'Already archived'
                : 'Archive User',
          extraActions: hasPermission('users.update')
            ? [
                {
                  label: 'Reset Password',
                  onClick: (row: UserListItem) => setResetUser(row),
                  disabled: (row: UserListItem) => Boolean(row.deletedAt),
                },
                {
                  label: 'Unlock Account',
                  onClick: (row: UserListItem) => unlockMutation.mutate(row.id),
                  disabled: (row: UserListItem) => row.status !== 'locked' || Boolean(row.deletedAt),
                },
                {
                  label: 'Reactivate Account',
                  onClick: (row: UserListItem) => reactivateMutation.mutate(row.id),
                  disabled: (row: UserListItem) =>
                    (row.status !== 'suspended' && row.status !== 'inactive') ||
                    Boolean(row.deletedAt),
                },
                {
                  label: 'Suspend Account',
                  destructive: true,
                  onClick: (row: UserListItem) => setSuspendUser(row),
                  disabled: (row: UserListItem) =>
                    row.id === currentUser?.id ||
                    row.status === 'suspended' ||
                    Boolean(row.deletedAt),
                },
                {
                  label: 'Send Invitation',
                  onClick: (row: UserListItem) => inviteMutation.mutate(row.id),
                  disabled: (row: UserListItem) => Boolean(row.deletedAt),
                },
                {
                  label: 'Revoke Sessions',
                  onClick: (row: UserListItem) => revokeSessionsMutation.mutate(row.id),
                  disabled: (row: UserListItem) =>
                    Boolean(row.deletedAt) || (row.activeSessionCount ?? 0) === 0,
                },
                {
                  label: 'Restore Account',
                  onClick: (row: UserListItem) => restoreMutation.mutate(row.id),
                  disabled: (row: UserListItem) => !row.deletedAt,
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create User Account</DialogTitle>
            <DialogDescription>
              Provision a new Revotek ERP user account, link an HR employee record, and assign roles.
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
              <TextInputField
                control={createForm.control}
                name="username"
                label="Username (Optional)"
                placeholder="e.g. rahul.sharma"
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
                  { label: 'Invited (Pending Activation)', value: 'invited' },
                  { label: 'Inactive', value: 'inactive' },
                ]}
              />
              <SelectField
                control={createForm.control}
                name="employeeId"
                label="Link HR Employee (Optional)"
                className="sm:col-span-2"
                options={[
                  { label: 'None (Standalone ERP User)', value: '__none__' },
                  ...unlinkedEmployees.map((emp) => ({
                    label: `${emp.employeeCode} — ${emp.fullName}${emp.departmentName ? ` (${emp.departmentName})` : ''}`,
                    value: emp.id,
                  })),
                ]}
              />
              <CheckboxField
                control={createForm.control}
                name="mustChangePassword"
                label="Require password change on first login"
              />
              <CheckboxField
                control={createForm.control}
                name="sendInvitation"
                label="Send welcome invitation email"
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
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
              <TextInputField
                control={editForm.control}
                name="username"
                label="Username"
                placeholder="e.g. rahul.sharma"
              />
              <TextInputField control={editForm.control} name="phone" label="Phone" />
              <SelectField
                control={editForm.control}
                name="status"
                label="Account Status"
                options={[
                  { label: 'Active', value: 'active' },
                  { label: 'Inactive', value: 'inactive' },
                  { label: 'Locked', value: 'locked' },
                  { label: 'Suspended', value: 'suspended' },
                  { label: 'Invited', value: 'invited' },
                ]}
              />
              <SelectField
                control={editForm.control}
                name="employeeId"
                label="Linked HR Employee"
                className="sm:col-span-2"
                options={editEmployeeOptions}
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

      {/* Suspend Account Dialog */}
      <Dialog open={Boolean(suspendUser)} onOpenChange={(open) => !open && setSuspendUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldOff className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Suspend User Account
            </DialogTitle>
            <DialogDescription>
              Suspending {suspendUser?.fullName} immediately revokes active sessions and blocks
              sign-in until reactivated.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={suspendForm.handleSubmit((vals) => {
              if (!suspendUser) return;
              suspendMutation.mutate({ userId: suspendUser.id, payload: vals });
            })}
            className="space-y-4"
          >
            <TextInputField
              control={suspendForm.control}
              name="reason"
              label="Suspension Reason"
              required
              placeholder="e.g. Extended unauthorized access attempts or offboarding hold"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSuspendUser(null)}
                disabled={suspendMutation.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={suspendMutation.isPending}>
                {suspendMutation.isPending ? 'Suspending...' : 'Confirm Suspension'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Enhanced User Profile Drawer/Dialog */}
      <RecordDetailDialog
        open={Boolean(viewingUser)}
        onOpenChange={(open) => !open && setViewingUser(null)}
        title={viewingUser?.fullName ?? 'User Account'}
        subtitle={viewingUser?.email}
        maxWidthClassName="sm:max-w-3xl"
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
                  title: 'Account & Organization Summary',
                  fields: [
                    { label: 'Full Name', value: viewingUser.fullName },
                    { label: 'Email', value: viewingUser.email },
                    { label: 'Username', value: viewingUser.username ? `@${viewingUser.username}` : '—' },
                    { label: 'Phone', value: viewingUser.phone },
                    { label: 'Department', value: viewingUser.departmentName ?? '—' },
                    { label: 'Designation', value: viewingUser.designationName ?? '—' },
                    { label: 'Employee Code', value: viewingUser.employeeCode ?? 'Not linked' },
                    { label: 'Reporting Manager', value: viewingUser.reportingManagerName ?? '—' },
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
                    ...(viewingUser.suspendedReason
                      ? [{ label: 'Suspension Reason', value: viewingUser.suspendedReason, span: 2 as const }]
                      : []),
                    ...(viewingUser.lockedReason
                      ? [{ label: 'Lockout Reason', value: viewingUser.lockedReason, span: 2 as const }]
                      : []),
                  ],
                },
              ]
            : []
        }
      >
        {viewingUser ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/20 p-4">
              <div className="mb-2 flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Recent Sessions ({userSessionsQuery.data?.data?.length ?? 0})
                </h4>
                {hasPermission('users.update') && (viewingUser.activeSessionCount ?? 0) > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => revokeSessionsMutation.mutate(viewingUser.id)}
                  >
                    Revoke All Sessions
                  </Button>
                ) : null}
              </div>
              {userSessionsQuery.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading sessions...</p>
              ) : (userSessionsQuery.data?.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No session history found.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {(userSessionsQuery.data?.data ?? []).slice(0, 5).map((s) => (
                    <div key={s.id} className="flex items-center justify-between rounded border border-border bg-background p-2">
                      <div>
                        <p className="font-medium text-foreground">
                          {s.deviceLabel || s.deviceType} • {s.ipAddress ?? 'Unknown IP'}
                        </p>
                        <p className="text-muted-foreground">
                          Created {new Date(s.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant={s.revokedAt ? 'secondary' : 'success'}>
                        {s.revokedAt ? 'Revoked' : 'Active'}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-muted/20 p-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recent Login Events
              </h4>
              {userLoginHistoryQuery.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading login events...</p>
              ) : (userLoginHistoryQuery.data?.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No login events recorded.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {(userLoginHistoryQuery.data?.data ?? []).slice(0, 5).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0">
                      <span>
                        <strong className="font-mono">{ev.eventType}</strong> •{' '}
                        {ev.ipAddress ?? 'Unknown IP'}
                        {ev.failureReason ? ` (${ev.failureReason})` : ''}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-border bg-muted/20 p-4">
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recent Audit Activity
              </h4>
              {userActivityQuery.isLoading ? (
                <p className="text-xs text-muted-foreground">Loading audit trail...</p>
              ) : (userActivityQuery.data?.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">No recent actions logged.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {(userActivityQuery.data?.data ?? []).slice(0, 5).map((act) => (
                    <div key={act.id} className="flex items-center justify-between border-b border-border/60 pb-1 last:border-0">
                      <span>
                        <span className="font-mono">{act.action}</span> on {act.entityType}
                      </span>
                      <span className="text-muted-foreground">
                        {new Date(act.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </RecordDetailDialog>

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
