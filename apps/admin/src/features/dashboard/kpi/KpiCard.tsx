import * as React from 'react';
import { ArrowUpRight, Lock, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export type KpiTone = 'navy' | 'blue' | 'emerald' | 'amber' | 'rose' | 'slate';

export type KpiModuleStatus = 'live' | 'module_pending' | 'restricted';

export interface KpiProgressMeta {
  value: number;
  label?: string;
}

export interface KpiCardProps {
  title: string;
  value: string;
  icon: LucideIcon;
  tone?: KpiTone;
  status?: KpiModuleStatus;
  subtitle?: string;
  contextLabel?: string;
  progress?: KpiProgressMeta;
  isZeroAlert?: boolean;
  onNavigate?: () => void;
  navigateLabel?: string;
  className?: string;
}

export interface SystemStatusCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: LucideIcon;
  tone?: KpiTone;
  statusLabel: string;
  statusVariant?: 'success' | 'destructive' | 'secondary' | 'outline';
  onNavigate?: () => void;
  navigateLabel?: string;
}

interface ToneStyles {
  accentBar: string;
  iconBox: string;
  iconColor: string;
  progressFill: string;
  valueColor: string;
  hoverRing: string;
}

const TONE_MAP: Record<KpiTone, ToneStyles> = {
  navy: {
    accentBar: 'from-[#123B70] to-[#1E56A0]',
    iconBox: 'bg-[#123B70]/10 ring-1 ring-[#123B70]/15',
    iconColor: 'text-[#123B70]',
    progressFill: 'bg-[#123B70]',
    valueColor: 'text-[#0F172A]',
    hoverRing: 'hover:border-[#123B70]/35 hover:shadow-md',
  },
  blue: {
    accentBar: 'from-[#1D4ED8] to-[#3B82F6]',
    iconBox: 'bg-blue-50 ring-1 ring-blue-200/70',
    iconColor: 'text-blue-700',
    progressFill: 'bg-blue-600',
    valueColor: 'text-slate-900',
    hoverRing: 'hover:border-blue-300 hover:shadow-md',
  },
  emerald: {
    accentBar: 'from-emerald-600 to-teal-500',
    iconBox: 'bg-emerald-50 ring-1 ring-emerald-200/70',
    iconColor: 'text-emerald-700',
    progressFill: 'bg-emerald-600',
    valueColor: 'text-slate-900',
    hoverRing: 'hover:border-emerald-300 hover:shadow-md',
  },
  amber: {
    accentBar: 'from-amber-500 to-orange-500',
    iconBox: 'bg-amber-50 ring-1 ring-amber-200/80',
    iconColor: 'text-amber-700',
    progressFill: 'bg-amber-500',
    valueColor: 'text-slate-900',
    hoverRing: 'hover:border-amber-300 hover:shadow-md',
  },
  rose: {
    accentBar: 'from-rose-600 to-red-500',
    iconBox: 'bg-rose-50 ring-1 ring-rose-200/80',
    iconColor: 'text-rose-700',
    progressFill: 'bg-rose-600',
    valueColor: 'text-slate-900',
    hoverRing: 'hover:border-rose-300 hover:shadow-md',
  },
  slate: {
    accentBar: 'from-slate-500 to-slate-400',
    iconBox: 'bg-slate-100 ring-1 ring-slate-200',
    iconColor: 'text-slate-600',
    progressFill: 'bg-slate-500',
    valueColor: 'text-slate-900',
    hoverRing: 'hover:border-slate-300 hover:shadow-md',
  },
};

function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function KpiSection({
  title,
  description,
  badge,
  children,
  className,
}: {
  title: string;
  description?: string;
  badge?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('space-y-3', className)} aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
        <div className="flex items-center gap-2.5">
          <span className="h-4 w-1 rounded-full bg-[#123B70]" aria-hidden="true" />
          <h2 className="text-sm font-semibold tracking-tight text-[#123B70]">{title}</h2>
          {badge ? (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {badge}
            </span>
          ) : null}
        </div>
        {description ? <p className="text-xs text-slate-500">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export function KpiCardIcon({
  icon: Icon,
  tone = 'blue',
  restricted = false,
}: {
  icon: LucideIcon;
  tone?: KpiTone;
  restricted?: boolean;
}) {
  const styles = restricted ? TONE_MAP.slate : TONE_MAP[tone];
  return (
    <div
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105',
        styles.iconBox,
      )}
    >
      {restricted ? (
        <Lock className="h-4 w-4 text-slate-500" />
      ) : (
        <Icon className={cn('h-5 w-5', styles.iconColor)} />
      )}
    </div>
  );
}

export function KpiStatusPill({
  status = 'live',
}: {
  status?: KpiModuleStatus;
}) {
  if (status === 'restricted') {
    return (
      <Badge variant="outline" className="gap-1 border-slate-300 bg-slate-50 text-slate-600">
        <Lock className="h-3 w-3" />
        Restricted
      </Badge>
    );
  }
  if (status === 'module_pending') {
    return <Badge variant="warning">Pending</Badge>;
  }
  return (
    <Badge variant="success" className="gap-1.5">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
      Live
    </Badge>
  );
}

export function KpiCard({
  title,
  value,
  icon,
  tone = 'blue',
  status = 'live',
  subtitle,
  contextLabel,
  progress,
  isZeroAlert = false,
  onNavigate,
  navigateLabel,
  className,
}: KpiCardProps) {
  const isRestricted = status === 'restricted';
  const clickable = Boolean(onNavigate && !isRestricted);
  const styles = isRestricted ? TONE_MAP.slate : TONE_MAP[tone];
  const progressPct = progress ? clampPercentage(progress.value) : null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!clickable || !onNavigate) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onNavigate();
    }
  };

  return (
    <Card
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable && navigateLabel ? `${title} — ${navigateLabel}` : undefined}
      onClick={clickable ? onNavigate : undefined}
      onKeyDown={clickable ? handleKeyDown : undefined}
      className={cn(
        'group relative flex h-full flex-col justify-between overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200',
        isRestricted
          ? 'bg-slate-50/70'
          : cn('hover:-translate-y-0.5', styles.hoverRing),
        clickable &&
          'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#123B70] focus-visible:ring-offset-2',
        className,
      )}
    >
      <div
        className={cn(
          'h-1 w-full bg-gradient-to-r',
          isRestricted ? 'from-slate-300 to-slate-200' : styles.accentBar,
        )}
        aria-hidden="true"
      />
      <CardContent className="flex flex-1 flex-col justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="truncate text-xs font-semibold uppercase tracking-wider text-slate-500">
              {title}
            </p>
            <div
              className={cn(
                'text-2xl font-bold tracking-tight tabular-nums sm:text-[26px]',
                isRestricted ? 'text-slate-400' : styles.valueColor,
              )}
            >
              {isRestricted ? 'Restricted' : value}
            </div>
          </div>
          <KpiCardIcon icon={icon} tone={tone} restricted={isRestricted} />
        </div>

        <div className="space-y-2.5">
          {!isRestricted && progressPct !== null ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>{progress?.label ?? 'Share'}</span>
                <span className="tabular-nums font-semibold text-slate-700">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn('h-full rounded-full transition-all duration-300', styles.progressFill)}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <span
              className={cn(
                'truncate text-xs',
                isZeroAlert ? 'font-medium text-emerald-700' : 'text-slate-500',
              )}
              title={contextLabel ?? subtitle}
            >
              {isRestricted ? 'Role permission required' : (contextLabel ?? subtitle ?? 'Current period')}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <KpiStatusPill status={status} />
              {clickable ? (
                <ArrowUpRight
                  className="h-3.5 w-3.5 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#123B70]"
                  aria-hidden="true"
                />
              ) : null}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function FinancialKpiCard(props: KpiCardProps) {
  return (
    <KpiCard
      {...props}
      className={cn(
        'bg-gradient-to-br from-white via-white to-slate-50/70',
        props.className,
      )}
    />
  );
}

export function WarningKpiCard({
  hasAttention,
  ...props
}: KpiCardProps & { hasAttention?: boolean }) {
  return (
    <KpiCard
      {...props}
      tone={hasAttention ? props.tone ?? 'amber' : 'emerald'}
      isZeroAlert={!hasAttention && props.status !== 'restricted'}
      className={cn(
        hasAttention && props.status !== 'restricted' ? 'border-amber-200/90 bg-amber-50/15' : undefined,
        props.className,
      )}
    />
  );
}

export function SystemStatusCard({
  title,
  value,
  subtitle,
  icon,
  tone = 'navy',
  statusLabel,
  statusVariant = 'success',
  onNavigate,
  navigateLabel,
}: SystemStatusCardProps) {
  const styles = TONE_MAP[tone];
  const clickable = Boolean(onNavigate);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!clickable || !onNavigate) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onNavigate();
    }
  };

  return (
    <Card
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable && navigateLabel ? `${title} — ${navigateLabel}` : undefined}
      onClick={clickable ? onNavigate : undefined}
      onKeyDown={clickable ? handleKeyDown : undefined}
      className={cn(
        'group relative overflow-hidden rounded-xl border border-slate-200/90 bg-gradient-to-br from-white to-slate-50/60 shadow-sm transition-all duration-200',
        clickable
          ? cn('cursor-pointer hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#123B70] focus-visible:ring-offset-2', styles.hoverRing)
          : 'hover:border-slate-300',
      )}
    >
      <div className={cn('h-1 w-full bg-gradient-to-r', styles.accentBar)} aria-hidden="true" />
      <CardContent className="flex items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0 space-y-1.5">
          <div className="flex items-center gap-2">
            <p className="truncate text-xs font-semibold uppercase tracking-wider text-slate-500">
              {title}
            </p>
            <Badge variant={statusVariant} className="text-[10px]">
              {statusLabel}
            </Badge>
          </div>
          <div className={cn('text-2xl font-bold tracking-tight tabular-nums', styles.valueColor)}>
            {value}
          </div>
          <p className="truncate text-xs text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-col items-end gap-2">
          <KpiCardIcon icon={icon} tone={tone} />
          {clickable ? (
            <ArrowUpRight
              className="h-3.5 w-3.5 text-slate-400 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#123B70]"
              aria-hidden="true"
            />
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export function KpiDashboardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard metrics">
      <div className="grid gap-4 md:grid-cols-3">
        {[1, 2, 3].map((item) => (
          <Card key={item} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="h-1 w-full bg-slate-200" />
            <CardContent className="flex items-center justify-between gap-4 p-5">
              <div className="space-y-2.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3 w-40" />
              </div>
              <Skeleton className="h-10 w-10 rounded-xl" />
            </CardContent>
          </Card>
        ))}
      </div>

      {[1, 2, 3].map((sectionIdx) => (
        <div key={sectionIdx} className="space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
            <Skeleton className="h-4 w-1 rounded-full" />
            <Skeleton className="h-4 w-40" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((cardIdx) => (
              <Card key={cardIdx} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="h-1 w-full bg-slate-200" />
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-7 w-24" />
                    </div>
                    <Skeleton className="h-10 w-10 rounded-xl" />
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                    <Skeleton className="h-3 w-32" />
                    <Skeleton className="h-5 w-14 rounded-full" />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
