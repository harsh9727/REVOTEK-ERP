import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ExternalLink, Network, Search, ShieldCheck, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiGet } from '@/lib/api/client';

interface OrgHierarchyNodeItem {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  status: string;
  departmentId: string;
  departmentName: string;
  designationId: string;
  designationName: string;
  designationLevel: number;
  reportingManagerId: string | null;
  userId: string | null;
  userStatus: string | null;
  userRoles: string[];
  directReportCount: number;
}

interface OrgHierarchyResponse {
  nodes: OrgHierarchyNodeItem[];
  stats: {
    totalEmployees: number;
    linkedErpUsers: number;
    departmentsCovered: number;
    rootLeaders: number;
  };
}

function HierarchyTreeBranch({
  node,
  childrenMap,
  expanded,
  onToggle,
  depth = 0,
}: {
  node: OrgHierarchyNodeItem;
  childrenMap: Map<string, OrgHierarchyNodeItem[]>;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  depth?: number;
}) {
  const reports = childrenMap.get(node.id) ?? [];
  const isOpen = expanded.has(node.id);

  return (
    <div className={depth > 0 ? 'ml-6 border-l border-border pl-4' : ''}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2.5 shadow-xs">
        <div className="flex items-start gap-2">
          {reports.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-0.5 h-6 w-6 shrink-0"
              aria-label={isOpen ? `Collapse reports for ${node.fullName}` : `Expand reports for ${node.fullName}`}
              onClick={() => onToggle(node.id)}
            >
              {isOpen ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          ) : (
            <span className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40 ml-2 mr-2" />
          )}

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{node.fullName}</span>
              <Badge variant="outline" className="font-mono text-[10px]">
                {node.employeeCode}
              </Badge>
              <Badge variant="secondary" className="text-[10px]">
                {node.designationName}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {node.departmentName} • {node.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {reports.length > 0 ? (
            <Badge variant="outline" className="text-[11px]">
              {reports.length} direct report{reports.length > 1 ? 's' : ''}
            </Badge>
          ) : null}
          {node.userId ? (
            <Badge variant={node.userStatus === 'active' ? 'success' : 'warning'} className="text-[11px]">
              <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
              ERP: {node.userRoles[0] ?? node.userStatus ?? 'Linked'}
            </Badge>
          ) : (
            <Badge variant="secondary" className="text-[11px]">
              No ERP Login
            </Badge>
          )}
        </div>
      </div>

      {reports.length > 0 && isOpen ? (
        <div className="mt-1">
          {reports.map((child) => (
            <HierarchyTreeBranch
              key={child.id}
              node={child}
              childrenMap={childrenMap}
              expanded={expanded}
              onToggle={onToggle}
              depth={depth + 1}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function OrgHierarchyPage() {
  const [search, setSearch] = React.useState('');
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());

  const hierarchyQuery = useQuery({
    queryKey: ['admin', 'org-hierarchy'],
    queryFn: () => apiGet<OrgHierarchyResponse>('/admin/org-hierarchy'),
  });

  const nodes = React.useMemo(
    () => hierarchyQuery.data?.data?.nodes ?? [],
    [hierarchyQuery.data],
  );

  React.useEffect(() => {
    if (nodes.length > 0 && expanded.size === 0) {
      setExpanded(new Set(nodes.filter((n) => n.directReportCount > 0).map((n) => n.id)));
    }
  }, [nodes, expanded.size]);

  const { roots, childrenMap, matchedNodes } = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, OrgHierarchyNodeItem[]>();
    for (const node of nodes) {
      if (node.reportingManagerId) {
        const list = map.get(node.reportingManagerId) ?? [];
        list.push(node);
        map.set(node.reportingManagerId, list);
      }
    }
    const rootNodes = nodes.filter((n) => !n.reportingManagerId);
    const matches = q
      ? nodes.filter(
          (n) =>
            n.fullName.toLowerCase().includes(q) ||
            n.employeeCode.toLowerCase().includes(q) ||
            n.departmentName.toLowerCase().includes(q) ||
            n.designationName.toLowerCase().includes(q),
        )
      : [];
    return { roots: rootNodes, childrenMap: map, matchedNodes: matches };
  }, [nodes, search]);

  if (hierarchyQuery.isLoading) {
    return <PageLoadingState rows={6} />;
  }

  if (hierarchyQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Organizational Reporting Hierarchy"
          description="Reporting tree built directly from HR employees, designations, and ERP access roles."
        />
        <ErrorState message={hierarchyQuery.error.message} onRetry={() => void hierarchyQuery.refetch()} />
      </div>
    );
  }

  const stats = hierarchyQuery.data?.data?.stats;

  const toggleNode = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organizational Reporting Hierarchy"
        description="Live reporting chain and ERP access posture synced from HR employee reporting lines."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to="/hr/employees">
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Reporting Lines
              </Link>
            </Button>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to="/admin/departments">Departments Overview</Link>
            </Button>
          </div>
        }
      />

      {stats ? (
        <div className="grid gap-4 sm:grid-cols-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Total Employees
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalEmployees}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Linked ERP Users
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2 text-2xl font-bold text-primary">
                <UserCheck className="h-5 w-5" aria-hidden="true" />
                {stats.linkedErpUsers}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Departments Covered
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.departmentsCovered}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Top-Level Nodes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2 text-2xl font-bold">
                <Network className="h-5 w-5 text-sky-600" aria-hidden="true" />
                {stats.rootLeaders}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee, designation, or department..."
            className="pl-9"
          />
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExpanded(new Set(nodes.map((n) => n.id)))}
          >
            Expand All
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(new Set())}>
            Collapse All
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {search.trim() ? `Search Matches (${matchedNodes.length})` : 'Reporting Chain Tree'}
          </CardTitle>
          <CardDescription>
            Each node displays HR title, department, direct report count, and ERP account status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {search.trim() ? (
            matchedNodes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No employees match "{search}".</p>
            ) : (
              <div className="space-y-2">
                {matchedNodes.map((node) => (
                  <HierarchyTreeBranch
                    key={node.id}
                    node={node}
                    childrenMap={new Map()}
                    expanded={expanded}
                    onToggle={toggleNode}
                  />
                ))}
              </div>
            )
          ) : roots.length === 0 ? (
            <p className="text-sm text-muted-foreground">No active employees found.</p>
          ) : (
            <div className="space-y-2">
              {roots.map((root) => (
                <HierarchyTreeBranch
                  key={root.id}
                  node={root}
                  childrenMap={childrenMap}
                  expanded={expanded}
                  onToggle={toggleNode}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
