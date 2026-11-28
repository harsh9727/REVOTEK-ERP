import type { DashboardChartDataset } from '@revotek/shared';
import { BarChart3, Lock } from 'lucide-react';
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
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const CHART_PALETTE = ['#123B70', '#0284C7', '#16A34A', '#D97706', '#64748B'];

export function DashboardChartCard({ dataset }: { dataset: DashboardChartDataset }) {
  const renderVisualization = () => {
    if (dataset.moduleStatus === 'restricted') {
      return (
        <div className="flex h-56 flex-col items-center justify-center rounded-md border border-dashed border-border bg-background px-4 text-center">
          <Lock className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-foreground">Restricted by Role</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Your role does not include read access to this analytical dataset.
          </p>
        </div>
      );
    }

    if (dataset.data.length === 0) {
      return (
        <div className="flex h-56 flex-col items-center justify-center rounded-md border border-dashed border-border bg-background px-4 text-center">
          <BarChart3 className="h-6 w-6 text-primary/70" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-foreground">Awaiting PostgreSQL Records</p>
          <p className="mt-1 max-w-xs text-xs text-muted-foreground">
            Real data from PostgreSQL will chart here automatically once {dataset.sourcePhase}{' '}
            operational records exist for the selected period.
          </p>
        </div>
      );
    }

    if (dataset.key === 'monthlyRevenue' || dataset.key === 'monthlyExpenses') {
      const stroke = dataset.key === 'monthlyRevenue' ? '#123B70' : '#D97706';
      return (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={dataset.data}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
              <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
              <Tooltip />
              <Area type="monotone" dataKey="value" stroke={stroke} fill={stroke} fillOpacity={0.12} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      );
    }

    if (dataset.key === 'departmentEmployees' || dataset.key === 'amcOverview') {
      return (
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={dataset.data} dataKey="value" nameKey="label" outerRadius={80} label>
                {dataset.data.map((entry, idx) => (
                  <Cell key={entry.label} fill={CHART_PALETTE[idx % CHART_PALETTE.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      );
    }

    return (
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dataset.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748B' }} />
            <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
            <Tooltip />
            <Bar dataKey="value" fill="#123B70" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base">{dataset.title}</CardTitle>
          <CardDescription>Source: {dataset.sourcePhase}</CardDescription>
        </div>
        <Badge
          variant={
            dataset.moduleStatus === 'live'
              ? 'success'
              : dataset.moduleStatus === 'restricted'
                ? 'secondary'
                : 'outline'
          }
        >
          {dataset.moduleStatus === 'live'
            ? 'Live'
            : dataset.moduleStatus === 'restricted'
              ? 'Restricted'
              : dataset.sourcePhase}
        </Badge>
      </CardHeader>
      <CardContent>{renderVisualization()}</CardContent>
    </Card>
  );
}
