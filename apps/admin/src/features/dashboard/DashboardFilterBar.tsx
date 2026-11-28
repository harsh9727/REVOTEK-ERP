import type { DashboardDatePreset } from '@revotek/shared';
import { Calendar, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const PRESET_OPTIONS: Array<{ value: DashboardDatePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
  { value: 'year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
];

export interface DashboardFilterState {
  preset: DashboardDatePreset;
  fromDate: string;
  toDate: string;
}

export function DashboardFilterBar({
  filter,
  resolvedRange,
  isFetching,
  onChange,
  onRefresh,
}: {
  filter: DashboardFilterState;
  resolvedRange?: { fromDate: string; toDate: string };
  isFetching?: boolean;
  onChange: (next: DashboardFilterState) => void;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESET_OPTIONS.map((opt) => (
          <Button
            key={opt.value}
            type="button"
            size="sm"
            variant={filter.preset === opt.value ? 'default' : 'outline'}
            onClick={() => onChange({ ...filter, preset: opt.value })}
            className={cn('h-8 text-xs')}
          >
            {opt.label}
          </Button>
        ))}

        {filter.preset === 'custom' ? (
          <div className="flex flex-wrap items-center gap-2 pl-1">
            <Input
              type="date"
              aria-label="Dashboard from date"
              value={filter.fromDate}
              onChange={(e) => onChange({ ...filter, fromDate: e.target.value })}
              className="h-8 w-36 text-xs"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              type="date"
              aria-label="Dashboard to date"
              value={filter.toDate}
              onChange={(e) => onChange({ ...filter, toDate: e.target.value })}
              className="h-8 w-36 text-xs"
            />
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {resolvedRange ? (
          <Badge variant="outline" className="gap-1.5 font-normal">
            <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {resolvedRange.fromDate} &rarr; {resolvedRange.toDate}
          </Badge>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          disabled={isFetching}
          className="h-8"
        >
          <RefreshCw
            className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>
    </div>
  );
}
