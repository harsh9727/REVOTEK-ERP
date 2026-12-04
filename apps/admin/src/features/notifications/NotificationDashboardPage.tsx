import { useQuery } from '@tanstack/react-query';
import type { NotificationDashboardData } from '@revotek/shared';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  Clock,
  MailCheck,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet } from '@/lib/api/client';

const PIE_COLORS = ['#123B70', '#D97706', '#16A34A', '#DC2626', '#0284C7', '#64748B'];

export function NotificationDashboardPage() {
  const dashQuery = useQuery({
    queryKey: ['notifications', 'dashboard'],
    queryFn: () => apiGet<NotificationDashboardData>('/notifications/dashboard'),
  });

  if (dashQuery.isLoading) return <PageLoadingState rows={6} />;
  if (dashQuery.isError) {
    return (
      <ErrorState
        message={dashQuery.error.message}
        onRetry={() => void dashQuery.refetch()}
      />
    );
  }

  const data = dashQuery.data?.data;
  if (!data) return null;

  const kpiCards = [
    { label: 'Total Notifications', value: data.kpis.totalNotifications, icon: Bell, accent: 'text-primary' },
    { label: 'Unread Notifications', value: data.kpis.unreadNotifications, icon: Clock, accent: 'text-amber-600' },
    { label: 'Read Notifications', value: data.kpis.readNotifications, icon: CheckCheck, accent: 'text-emerald-600' },
    { label: 'Critical Alerts', value: data.kpis.criticalNotifications, icon: ShieldAlert, accent: 'text-red-600' },
    { label: 'Pending Deliveries', value: data.kpis.pendingDeliveries, icon: AlertTriangle, accent: 'text-amber-600' },
    { label: 'Scheduled Jobs', value: data.kpis.scheduledJobs, icon: CalendarClock, accent: 'text-sky-600' },
    { label: 'Sent Count', value: data.kpis.sentDeliveries, icon: Send, accent: 'text-primary' },
    { label: 'Delivered Count', value: data.kpis.deliveredCount, icon: MailCheck, accent: 'text-emerald-600' },
    { label: 'Failed Deliveries', value: data.kpis.failedDeliveries, icon: XCircle, accent: 'text-red-600' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Management Dashboard"
        description="Real-time alert volume, channel delivery reliability, and failure diagnostics across Revotek ERP."
      />

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          return (
            <Card key={k.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-medium text-muted-foreground">{k.label}</CardTitle>
                <Icon className={`h-4 w-4 ${k.accent}`} />
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-foreground">{k.value}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Daily Notification Trend</CardTitle>
            <CardDescription>14-day total vs critical volume</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.charts.dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="total" stroke="#123B70" fill="#123B70" fillOpacity={0.18} />
                <Area type="monotone" dataKey="critical" stroke="#DC2626" fill="#DC2626" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Module-wise Notifications</CardTitle>
            <CardDescription>Distribution across ERP modules</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byModule}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="module" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#123B70" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Priority-wise Distribution</CardTitle>
            <CardDescription>Critical, High, Medium, Normal & Low</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byPriority}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="priority" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Channel-wise Delivery</CardTitle>
            <CardDescription>Sent, delivered & failed by channel</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.byChannel}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="channel" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="delivered" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="sent" fill="#0284C7" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failed" fill="#DC2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Read vs Unread</CardTitle>
            <CardDescription>Acknowledgement ratio</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.charts.readVsUnread} dataKey="value" nameKey="name" outerRadius={80} label>
                  {data.charts.readVsUnread.map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Failed Delivery Analysis</CardTitle>
            <CardDescription>Top failure causes</CardDescription>
          </CardHeader>
          <CardContent className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.failedAnalysis} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="reason" type="category" width={160} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#DC2626" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
