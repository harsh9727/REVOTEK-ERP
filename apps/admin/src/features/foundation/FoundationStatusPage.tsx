import { useQuery } from '@tanstack/react-query';
import { APP_CONSTANTS, type HealthStatus } from '@revotek/shared';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  ServerCrash,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

export function FoundationStatusPage() {
  const healthQuery = useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => apiGet<HealthStatus>('/health'),
  });

  const health = healthQuery.data?.data;
  const requestId = healthQuery.data?.meta.requestId;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform Overview"
        description="Live backend API and PostgreSQL readiness. Business KPIs will populate here in Phase 4 after authentication and module schemas are deployed."
        actions={
          <>
            <Badge variant="outline">Timezone: {APP_CONSTANTS.timezone}</Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void healthQuery.refetch()}
              disabled={healthQuery.isFetching}
            >
              <RefreshCw
                className={`h-4 w-4 ${healthQuery.isFetching ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh Status
            </Button>
          </>
        }
      />

      <section className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                REST API Gateway
              </CardTitle>
              <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {healthQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Checking /api/v1/health...</p>
            ) : healthQuery.isError ? (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <ServerCrash className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>API unreachable: {healthQuery.error.message}</span>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <Badge variant={health?.status === 'ok' ? 'success' : 'warning'}>
                    {health?.status === 'ok' ? 'Healthy' : 'Degraded'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">v{health?.version}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Environment:{' '}
                  <span className="font-medium text-foreground">{health?.environment}</span>
                </p>
                {requestId ? (
                  <p className="truncate text-xs text-muted-foreground">
                    Request ID: <span className="font-mono">{requestId}</span>
                  </p>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                PostgreSQL &amp; Drizzle ORM
              </CardTitle>
              <Database className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {healthQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Checking database connectivity...</p>
            ) : healthQuery.isError ? (
              <Badge variant="secondary">Awaiting API connection</Badge>
            ) : (
              <>
                <Badge
                  variant={health?.database.status === 'connected' ? 'success' : 'destructive'}
                >
                  {health?.database.status === 'connected' ? 'Connected' : 'Disconnected'}
                </Badge>
                <p className="text-xs text-muted-foreground">
                  {health?.database.latencyMs !== null && health?.database.latencyMs !== undefined
                    ? `Query latency: ${health.database.latencyMs} ms`
                    : 'Configure DATABASE_URL and start PostgreSQL to verify connection.'}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Admin Shell &amp; Standards
              </CardTitle>
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <span>Phase 2 UI Foundation Ready</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Permission-aware navigation, global search, data tables, form primitives, dialogs, and
              toast system active.
            </p>
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>ERP Rollout Status</CardTitle>
          <CardDescription>
            Sequential phase delivery for Revotek Elevators ERP Admin Web Panel.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-md border border-border bg-background p-4">
            <Badge variant="success" className="mb-2">
              Phase 1 &bull; Complete
            </Badge>
            <p className="text-sm font-medium text-foreground">Project Foundation</p>
            <p className="mt-1 text-xs text-muted-foreground">
              pnpm monorepo, Express 5 API, Drizzle ORM &amp; Kit, health checks.
            </p>
          </div>
          <div className="rounded-md border border-border bg-background p-4">
            <Badge variant="success" className="mb-2">
              Phase 2 &bull; Active
            </Badge>
            <p className="text-sm font-medium text-foreground">Admin UI Foundation</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Sidebar, header, breadcrumbs, DataTable, RHF+Zod forms, dialogs, toasts.
            </p>
          </div>
          <div className="rounded-md border border-border bg-background p-4">
            <Badge variant="secondary" className="mb-2">
              Phase 3 &bull; Next
            </Badge>
            <p className="text-sm font-medium text-foreground">Auth &amp; RBAC</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Secure login, sessions, role &amp; permission matrix, audit logging.
            </p>
          </div>
          <div className="rounded-md border border-border bg-background p-4">
            <Badge variant="outline" className="mb-2">
              Phase 4–18
            </Badge>
            <p className="text-sm font-medium text-foreground">Dashboard &amp; Modules</p>
            <p className="mt-1 text-xs text-muted-foreground">
              CEO KPIs, HR, Tasks, CRM, Elevators, AMC, Inventory, Payroll &amp; Finance.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
