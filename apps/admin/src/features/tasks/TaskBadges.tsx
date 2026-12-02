import type {
  TaskCategory,
  TaskPriority,
  TaskStatus,
} from '@revotek/shared';
import { Badge } from '@/components/ui/badge';

export function formatTaskLabel(value: string | null | undefined): string {
  if (!value) return '-';
  return value.replace(/_/g, ' ').toUpperCase();
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const variantMap: Record<
    TaskStatus,
    'secondary' | 'warning' | 'success' | 'destructive' | 'outline'
  > = {
    draft: 'outline',
    new: 'secondary',
    pending: 'secondary',
    assigned: 'warning',
    accepted: 'warning',
    scheduled: 'warning',
    dispatched: 'warning',
    in_progress: 'warning',
    on_hold: 'destructive',
    pending_material: 'destructive',
    pending_customer: 'warning',
    completed: 'success',
    submitted_for_review: 'warning',
    approved: 'success',
    verified: 'success',
    reopened: 'destructive',
    cancelled: 'outline',
  };
  return <Badge variant={variantMap[status] ?? 'secondary'}>{formatTaskLabel(status)}</Badge>;
}

export function TaskPriorityBadge({ priority }: { priority: TaskPriority }) {
  const variantMap: Record<TaskPriority, 'secondary' | 'warning' | 'destructive'> = {
    low: 'secondary',
    normal: 'secondary',
    medium: 'secondary',
    high: 'warning',
    urgent: 'destructive',
    emergency: 'destructive',
  };
  return (
    <Badge variant={variantMap[priority] ?? 'secondary'}>
      {priority === 'emergency' ? 'EMERGENCY' : priority.toUpperCase()}
    </Badge>
  );
}

export function TaskCategoryBadge({ category }: { category?: TaskCategory }) {
  if (!category) return null;
  const labels: Record<TaskCategory, string> = {
    office: 'Office',
    field_service: 'Field Service',
    project_installation: 'Project / Install',
  };
  return <Badge variant="outline">{labels[category] ?? category}</Badge>;
}
