import {
  NOTIFICATION_CATEGORY_LABELS,
  type NotificationCategory,
  type NotificationItem,
  type NotificationPriority,
} from '@revotek/shared';

export const NOTIFICATION_SYNC_CHANNEL = 'revotek_notifications_sync';
const STORAGE_SYNC_KEY = 'revotek_notifications_sync_ts';

export function broadcastNotificationSync(): void {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
      channel.postMessage({ type: 'refresh', ts: Date.now() });
      channel.close();
    }
    window.localStorage.setItem(STORAGE_SYNC_KEY, String(Date.now()));
  } catch {
    // Ignore storage/broadcast quota restrictions
  }
}

export function subscribeNotificationSync(onSync: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  let channel: BroadcastChannel | null = null;
  try {
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(NOTIFICATION_SYNC_CHANNEL);
      channel.onmessage = () => onSync();
    }
  } catch {
    channel = null;
  }

  const handleStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_SYNC_KEY) onSync();
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) channel.close();
  };
}

export function getEffectivePriority(item: NotificationItem): NotificationPriority {
  if (item.priority) return item.priority;
  if (item.severity === 'critical') return 'critical';
  if (item.severity === 'warning') return 'high';
  return 'normal';
}

export function getPriorityBadgeVariant(
  priority: NotificationPriority,
): 'destructive' | 'warning' | 'default' | 'secondary' | 'outline' {
  switch (priority) {
    case 'critical':
      return 'destructive';
    case 'high':
    case 'medium':
      return 'warning';
    case 'normal':
      return 'default';
    case 'low':
    default:
      return 'secondary';
  }
}

export function getPriorityDotClass(priority: NotificationPriority): string {
  switch (priority) {
    case 'critical':
      return 'bg-red-600';
    case 'high':
      return 'bg-orange-500';
    case 'medium':
      return 'bg-amber-500';
    case 'normal':
      return 'bg-sky-600';
    case 'low':
    default:
      return 'bg-slate-400';
  }
}

export function getCategoryLabel(category: NotificationCategory | string): string {
  return (
    NOTIFICATION_CATEGORY_LABELS[category as NotificationCategory] ??
    category.replace(/_/g, ' ').toUpperCase()
  );
}

export function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 16);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
