import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, ExternalLink, Network, Search, ShieldCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiGet } from '@/lib/api/client';

interface DepartmentSummaryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  headEmployeeId: string | null;
  headEmployeeName: string | null;
  headEmployeeCode: string | null;
  employeeCount: number;
  linkedUserCount: number;
  designationCount: number;
  designations: Array<{
    id: string;
    code: string;
    name: string;
    level: number;
    isActive: boolean;
  }>;
}

export function AdminDepartmentsPage() {
  const [search, setSearch] = React.useState('');

  const summaryQuery = useQuery({
    queryKey: ['admin', 'departments-summary'],
    queryFn: () => apiGet<DepartmentSummaryItem[]>('/admin/departments-summary'),
  });

  const rows = React.useMemo(() => {
    const all = summaryQuery.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.headEmployeeName ?? '').toLowerCase().includes(q) ||
        d.designations.some((desig) => desig.name.toLowerCase().includes(q)),
    );
  }, [summaryQuery.data, search]);

  if (summaryQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (summaryQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Departments & Designations Overview"
          description="Unified governance view synced directly with HR master departments, designations, and user accounts."
        />
        <ErrorState message={summaryQuery.error.message} onRetry={() => void summaryQuery.refetch()} />
      </div>
    );
  }

  const allDepts = summaryQuery.data?.data ?? [];
  const totalEmployees = allDepts.reduce((acc, d) => acc + d.employeeCount, 0);
  const totalLinkedUsers = allDepts.reduce((acc, d) => acc + d.linkedUserCount, 0);
  const totalDesignations = allDepts.reduce((acc, d) => acc + d.designationCount, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Departments & Designations Overview"
        description="Centralized administrative summary synced live with HR Departments and Designations (single source of truth)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to="/hr/departments">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Manage HR Departments
              </Link>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to="/hr/designations">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Manage Designations
              </Link>
            </Button>
            <Button type="button" size="sm" asChild>
              <Link to="/admin/hierarchy">
                <Network className="h-3.5 w-3.5" aria-hidden="true" />
                View Reporting Hierarchy
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Departments
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{allDepts.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              HR Employees
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalEmployees}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Linked ERP Users
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">{totalLinkedUsers}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Designations
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalDesignations}</div>
          </CardContent>
        </Card>
      </div>

      <div className="relative max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search departments, heads, or designations..."
          className="pl-9"
        />
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No departments match your filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((dept) => (
            <Card key={dept.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                      {dept.name}
                    </CardTitle>
                    <CardDescription className="mt-0.5 font-mono text-xs">
                      {dept.code}
                    </CardDescription>
                  </div>
                  <Badge variant={dept.isActive ? 'success' : 'secondary'}>
                    {dept.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <span className="text-muted-foreground">Department Head</span>
                  <span className="font-medium text-foreground">
                    {dept.headEmployeeName
                      ? `${dept.headEmployeeName}${dept.headEmployeeCode ? ` (${dept.headEmployeeCode})` : ''}`
                      : 'Unassigned'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-2 text-center">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Employees</p>
                    <p className="mt-0.5 flex items-center justify-center gap-1 font-semibold">
                      <Users className="h-3 w-3 text-primary" aria-hidden="true" />
                      {dept.employeeCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">ERP Users</p>
                    <p className="mt-0.5 flex items-center justify-center gap-1 font-semibold">
                      <ShieldCheck className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                      {dept.linkedUserCount}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Titles</p>
                    <p className="mt-0.5 font-semibold">{dept.designationCount}</p>
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Assigned Designations
                  </p>
                  {dept.designations.length === 0 ? (
                    <p className="text-muted-foreground">No designations linked yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {dept.designations.map((desig) => (
                        <Badge key={desig.id} variant="outline" className="text-[11px]">
                          {desig.name} (L{desig.level})
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
