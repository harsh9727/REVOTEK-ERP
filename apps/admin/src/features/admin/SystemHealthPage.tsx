import { useQuery } from '@tanstack/react-query';
import type { AdminSystemHealthResponse } from '@revotek/shared';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Clock,
  Database,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

export function SystemHealthPage() {
  const healthQuery = useQuery({
    queryKey: ['admin', 'system-health'],
    queryFn: () => apiGet<AdminSystemHealthResponse>('/admin/system-health'),
  });

  if (healthQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (healthQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="System Health Monitor"
          description="Live database connectivity, mail delivery, media storage, and background scheduler diagnostics."
        />
        <ErrorState message={healthQuery.error.message} onRetry={() => void healthQuery.refetch()} />
      </div>
    );
  }

  const h = healthQuery.data?.data;
  if (!h) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Health Monitor"
        description="Real-time operational diagnostics across API, PostgreSQL, SMTP mailer, Cloudinary storage, and background jobs."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void healthQuery.refetch()}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw
              className={`h-4 w-4 ${healthQuery.isFetching ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Run Probe
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Overall Status</CardTitle>
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-1">
            <Badge
              variant={
                h.overallStatus === 'healthy'
                  ? 'success'
                  : h.overallStatus === 'warning'
                    ? 'warning'
                    : 'destructive'
              }
            >
              {h.overallStatus.toUpperCase()}
            </Badge>
            <p className="text-xs text-muted-foreground">
              v{h.apiVersion} ({h.environment}) • Uptime {Math.floor(h.uptimeSeconds / 60)}m
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">PostgreSQL</CardTitle>
            <Database className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-1">
            <Badge variant={h.database.status === 'healthy' ? 'success' : 'destructive'}>
              {h.database.status}
            </Badge>
            <p className="text-xs text-muted-foreground">Probe latency: {h.database.latencyMs} ms</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">SMTP Mailer</CardTitle>
            <Mail className="h-4 w-4 text-sky-600" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-1">
            <Badge variant={h.smtp.status === 'healthy' ? 'success' : 'warning'}>
              {h.smtp.configured ? h.smtp.status : 'Not configured'}
            </Badge>
            <p className="text-xs text-muted-foreground">
              {h.smtp.issues[0] ?? 'Operational email transport ready'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">
              Cloudinary & Scheduler
            </CardTitle>
            <Cloud className="h-4 w-4 text-primary" aria-hidden="true" />
          </CardHeader>
          <CardContent className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge variant={h.cloudinary.configured ? 'success' : 'warning'}>
                {h.cloudinary.assetCount} assets
              </Badge>
              <Badge variant={h.scheduler.failedJobs24h === 0 ? 'success' : 'warning'}>
                {h.scheduler.activeReportSchedules} schedules
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {h.scheduler.failedJobs24h} scheduler failures in last 24h
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent Background & Integration Failures</CardTitle>
          <CardDescription>Last 24 hours across report scheduler and email notifications</CardDescription>
        </CardHeader>
        <CardContent>
          {h.recentFailures.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-emerald-700">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Zero integration or scheduler failures detected in the last 24 hours.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {h.recentFailures.map((f, idx) => (
                <div
                  key={`${f.source}-${idx}`}
                  className="flex items-start justify-between gap-4 rounded-md border border-border p-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      <Badge variant="outline" className="font-mono">
                        {f.source}
                      </Badge>
                    </div>
                    <p className="text-foreground">{f.message}</p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {new Date(f.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
