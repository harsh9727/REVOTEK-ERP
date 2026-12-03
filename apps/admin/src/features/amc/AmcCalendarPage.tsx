import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AmcVisitItem, EmployeeItem } from '@revotek/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet } from '@/lib/api/client';

const STATUS_STYLE: Record<string, string> = {
  verified: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  missed: 'bg-red-100 text-red-900 border-red-300',
  in_progress: 'bg-blue-100 text-blue-900 border-blue-300',
  assigned: 'bg-indigo-50 text-indigo-900 border-indigo-200',
  rescheduled: 'bg-amber-50 text-amber-900 border-amber-200',
  scheduled: 'bg-muted text-foreground border-border',
  cancelled: 'bg-muted/40 text-muted-foreground line-through border-border',
};

export function AmcCalendarPage() {
  const [monthCursor, setMonthCursor] = React.useState(() => new Date().toISOString().slice(0, 7));
  const [techFilter, setTechFilter] = React.useState('all');

  const [yearNum, monthNum] = monthCursor.split('-').map(Number);
  const fromDate = `${monthCursor}-01`;
  const lastDay = new Date(Date.UTC(yearNum!, monthNum!, 0)).getUTCDate();
  const toDate = `${monthCursor}-${String(lastDay).padStart(2, '0')}`;

  const calQuery = useQuery({
    queryKey: ['amc', 'calendar', fromDate, toDate, techFilter],
    queryFn: ({ signal }) =>
      apiGet<AmcVisitItem[]>(
        '/amc/calendar',
        {
          fromDate,
          toDate,
          ...(techFilter !== 'all' ? { technicianEmployeeId: techFilter } : {}),
        },
        { signal },
      ),
  });

  const employeesQuery = useQuery({
    queryKey: ['hr', 'employees', 'lookup'],
    queryFn: () => apiGet<EmployeeItem[]>('/hr/employees', { page: 1, pageSize: 100 }),
  });

  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(yearNum!, monthNum! - 1 + delta, 1));
    setMonthCursor(dt.toISOString().slice(0, 7));
  };

  const visitsByDay = React.useMemo(() => {
    const map = new Map<string, AmcVisitItem[]>();
    for (const v of calQuery.data?.data ?? []) {
      const list = map.get(v.scheduledDate) ?? [];
      list.push(v);
      map.set(v.scheduledDate, list);
    }
    return map;
  }, [calQuery.data]);

  const firstWeekday = new Date(Date.UTC(yearNum!, monthNum! - 1, 1)).getUTCDay();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: lastDay }, (_, i) => i + 1),
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="AMC Service Calendar"
        description="Monthly visual schedule of per-elevator Preventive Maintenance and Breakdown visits."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={techFilter} onValueChange={setTechFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="All Technicians" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Technicians</SelectItem>
                {(employeesQuery.data?.data ?? []).map((e) => (
                  <SelectItem key={e.id} value={e.id}>{e.fullName}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" onClick={() => shiftMonth(-1)}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="min-w-24 text-center font-mono text-sm font-semibold">{monthCursor}</span>
            <Button variant="outline" size="icon" onClick={() => shiftMonth(1)}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        }
      />

      {calQuery.isLoading ? (
        <Skeleton className="h-96 w-full" />
      ) : calQuery.isError ? (
        <ErrorState message={calQuery.error.message} onRetry={() => void calQuery.refetch()} />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm">
              <span>{calQuery.data?.data.length ?? 0} Scheduled Elevator Visits in {monthCursor}</span>
              <div className="flex gap-2">
                <Badge variant="outline">Scheduled</Badge>
                <Badge variant="success">Completed</Badge>
                <Badge variant="destructive">Overdue / Missed</Badge>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-muted-foreground mb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {cells.map((day, idx) => {
                if (!day) return <div key={`empty-${idx}`} className="min-h-24 rounded-md bg-muted/20 p-1.5" />;
                const iso = `${monthCursor}-${String(day).padStart(2, '0')}`;
                const dayVisits = visitsByDay.get(iso) ?? [];
                return (
                  <div key={iso} className="min-h-24 rounded-md border border-border bg-card p-1.5">
                    <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                      <span>{day}</span>
                      {dayVisits.length > 0 ? (
                        <span className="text-[10px] text-muted-foreground">{dayVisits.length}</span>
                      ) : null}
                    </div>
                    <div className="space-y-1">
                      {dayVisits.slice(0, 3).map((v) => (
                        <div
                          key={v.id}
                          className={`truncate rounded border px-1 py-0.5 text-[10px] ${
                            v.isOverdue ? 'border-red-400 bg-red-100 text-red-900' : STATUS_STYLE[v.status] ?? 'bg-muted'
                          }`}
                          title={`${v.contractNumber} • ${v.siteName} (${v.elevatorCode ?? 'Lift'}) — ${v.technicianName ?? 'Unassigned'}`}
                        >
                          {v.elevatorCode ?? v.contractNumber} • {v.siteName}
                        </div>
                      ))}
                      {dayVisits.length > 3 ? (
                        <div className="text-[10px] font-medium text-primary">
                          +{dayVisits.length - 3} more
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
