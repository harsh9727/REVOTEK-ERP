import {
  GUIDANCE_IMPACT_LEVEL_LABELS,
  GUIDANCE_STATUS_LABELS,
  GUIDANCE_VERIFICATION_LABELS,
  type GuidanceImpactLevel,
  type GuidancePublicationStatus,
  type GuidanceVerificationStatus,
} from '@revotek/shared';
import { Badge } from '@/components/ui/badge';

export function GuidanceVerificationBadge({ status }: { status: GuidanceVerificationStatus }) {
  const styles: Record<GuidanceVerificationStatus, string> = {
    verified_implemented: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
    partially_implemented: 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300',
    planned: 'bg-slate-500/10 text-slate-700 border-slate-500/30 dark:text-slate-300',
    requires_confirmation: 'bg-orange-500/10 text-orange-700 border-orange-500/30 dark:text-orange-300',
  };

  return (
    <Badge variant="outline" className={`font-medium ${styles[status]}`}>
      {GUIDANCE_VERIFICATION_LABELS[status]}
    </Badge>
  );
}

export function GuidancePublicationStatusBadge({ status }: { status: GuidancePublicationStatus }) {
  const styles: Record<GuidancePublicationStatus, string> = {
    draft: 'bg-slate-500/10 text-slate-700 border-slate-500/30',
    in_review: 'bg-blue-500/10 text-blue-700 border-blue-500/30',
    approved: 'bg-indigo-500/10 text-indigo-700 border-indigo-500/30',
    published: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30',
    archived: 'bg-rose-500/10 text-rose-700 border-rose-500/30',
  };

  return (
    <Badge variant="outline" className={`font-medium ${styles[status]}`}>
      {GUIDANCE_STATUS_LABELS[status]}
    </Badge>
  );
}

export function GuidanceImpactBadge({ level }: { level: GuidanceImpactLevel }) {
  const styles: Record<GuidanceImpactLevel, string> = {
    direct: 'bg-rose-500/10 text-rose-700 border-rose-500/30',
    indirect: 'bg-amber-500/10 text-amber-700 border-amber-500/30',
    potential: 'bg-sky-500/10 text-sky-700 border-sky-500/30',
    none: 'bg-slate-500/10 text-slate-600 border-slate-500/30',
  };

  return (
    <Badge variant="outline" className={`font-medium ${styles[level]}`}>
      {GUIDANCE_IMPACT_LEVEL_LABELS[level]}
    </Badge>
  );
}
