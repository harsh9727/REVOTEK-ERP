import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PermissionItem, RoleListItem } from '@revotek/shared';
import { Check, Lock, Search, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiGet } from '@/lib/api/client';

export function PermissionManagementPage() {
  const [search, setSearch] = React.useState('');
  const [moduleFilter, setModuleFilter] = React.useState('all');
  const [categoryFilter, setCategoryFilter] = React.useState('all');
  const [sensitiveOnly, setSensitiveOnly] = React.useState(false);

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

  const moduleOptions = React.useMemo(
    () => Array.from(new Set(permissions.map((p) => p.module))).sort(),
    [permissions],
  );

  const categoryOptions = React.useMemo(
    () =>
      Array.from(
        new Set(permissions.map((p) => p.category ?? 'core').filter(Boolean)),
      ).sort(),
    [permissions],
  );

  const filteredPermissions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return permissions.filter((p) => {
      if (moduleFilter !== 'all' && p.module !== moduleFilter) return false;
      if (categoryFilter !== 'all' && (p.category ?? 'core') !== categoryFilter) return false;
      if (sensitiveOnly && !p.isSensitive) return false;
      if (
        q &&
        !p.code.toLowerCase().includes(q) &&
        !p.module.toLowerCase().includes(q) &&
        !(p.description ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [permissions, search, moduleFilter, categoryFilter, sensitiveOnly]);

  if (rolesQuery.isLoading || permissionsQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (rolesQuery.isError || permissionsQuery.isError) {
    return (
      <ErrorState
        message={rolesQuery.error?.message || permissionsQuery.error?.message || 'Failed to load permission matrix.'}
        onRetry={() => {
          void rolesQuery.refetch();
          void permissionsQuery.refetch();
        }}
      />
    );
  }

  const displayedRoles = roles.slice(0, 8);
  const sensitiveCount = permissions.filter((p) => p.isSensitive).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Permission Management & RBAC Matrix"
        description="Centralized permission catalog categorized across ERP modules with sensitivity controls and role coverage."
        actions={
          <Button type="button" variant="outline" size="sm" asChild>
            <Link to="/admin/roles">Edit Role Assignments</Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Total Permissions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{permissions.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Covered Modules
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{moduleOptions.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Sensitive Controls
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">{sensitiveCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Active Roles
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{roles.length}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Permission Matrix Filter</CardTitle>
          <CardDescription>
            Inspect which system and custom roles carry each module permission
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code or description..."
                className="pl-9"
              />
            </div>

            <Select value={moduleFilter} onValueChange={setModuleFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by Module" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Modules</SelectItem>
                {moduleOptions.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {categoryOptions.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c.replace(/_/g, ' ')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant={sensitiveOnly ? 'default' : 'outline'}
              onClick={() => setSensitiveOnly((v) => !v)}
            >
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              {sensitiveOnly ? 'Sensitive Only' : 'All Sensitivity Levels'}
            </Button>
          </div>

          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/60 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Module / Permission</th>
                  <th className="px-3 py-2.5 font-semibold">Category</th>
                  {displayedRoles.map((role) => (
                    <th key={role.id} className="px-2 py-2.5 text-center font-semibold">
                      <span className="block max-w-[96px] truncate" title={role.name}>
                        {role.name}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPermissions.map((perm) => (
                  <tr key={perm.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-medium text-foreground">{perm.code}</span>
                        {perm.isSensitive ? (
                          <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                            <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                            Sensitive
                          </Badge>
                        ) : null}
                      </div>
                      {perm.description ? (
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {perm.description}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className="text-[10px]">
                        {perm.category ?? 'core'}
                      </Badge>
                    </td>
                    {displayedRoles.map((role) => {
                      const granted =
                        role.code === 'ceo_super_admin' || role.permissionIds.includes(perm.id);
                      return (
                        <td key={`${perm.id}-${role.id}`} className="px-2 py-2 text-center">
                          {granted ? (
                            <Check className="mx-auto h-4 w-4 text-emerald-600" aria-label="Granted" />
                          ) : (
                            <span className="text-muted-foreground/40">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
