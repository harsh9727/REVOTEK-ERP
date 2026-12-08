import React, { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Calendar, CheckCheck, Megaphone } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppLoader } from '@/components/ui/AppLoader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import { essQueryKeys, essService } from '@/services/ess/ess.service';
import { formatIsoDateShort, getStatusTone } from '@/services/ess/ess.utils';

export default function AlertsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: essQueryKeys.notifications,
    queryFn: () => essService.getNotifications({ page: 1, pageSize: 40 }),
    staleTime: 20_000,
  });

  const announcementsQuery = useQuery({
    queryKey: essQueryKeys.announcements('all'),
    queryFn: () => essService.getAnnouncements({ pageSize: 5 }),
    staleTime: 30_000,
  });

  const invalidateAlerts = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: essQueryKeys.notifications }),
      queryClient.invalidateQueries({ queryKey: ['ess', 'announcements'] }),
      queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
    ]);
  }, [queryClient]);

  const markReadMutation = useMutation({
    mutationFn: (id: string) => essService.markNotificationRead(id),
    onSuccess: () => {
      void invalidateAlerts();
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => essService.markAllNotificationsRead(),
    onSuccess: () => {
      void invalidateAlerts();
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invalidateAlerts();
    } finally {
      setRefreshing(false);
    }
  }, [invalidateAlerts]);

  const feed = notificationsQuery.data;
  const items = feed?.items ?? [];
  const annUnread = announcementsQuery.data?.unreadCount ?? 0;

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void onRefresh();
          }}
          tintColor={theme.colors.primary}
        />
      }
    >
      <AppHeader
        title="Alerts & Notices"
        subtitle={`${feed?.unreadCount ?? 0} unread notification(s)`}
        rightAction={
          (feed?.unreadCount ?? 0) > 0 ? (
            <AppButton
              title="Read All"
              size="sm"
              variant="ghost"
              loading={markAllReadMutation.isPending}
              leftIcon={<CheckCheck size={15} color={theme.colors.primary} />}
              onPress={() => markAllReadMutation.mutate()}
            />
          ) : (
            <StatusBadge label="Up To Date" tone="success" />
          )
        }
      />

      {/* Quick Links to Announcements & Holidays */}
      <View style={styles.topLinks}>
        <AppButton
          title={`Announcements${annUnread > 0 ? ` (${annUnread})` : ''}`}
          size="sm"
          variant="outline"
          style={styles.flexHalf}
          leftIcon={<Megaphone size={15} color={theme.colors.primary} />}
          onPress={() => router.push('/ess/announcements')}
        />
        <AppButton
          title="Holidays & Schedule"
          size="sm"
          variant="outline"
          style={styles.flexHalf}
          leftIcon={<Calendar size={15} color={theme.colors.primary} />}
          onPress={() => router.push('/ess/schedule')}
        />
      </View>

      {notificationsQuery.isLoading && !feed ? (
        <AppLoader message="Loading your notifications..." />
      ) : notificationsQuery.isError && !feed ? (
        <ErrorState
          title="Unable to Load Notifications"
          description={parseAxiosError(notificationsQuery.error).message}
          onRetry={() => {
            void notificationsQuery.refetch();
          }}
        />
      ) : items.length > 0 ? (
        <AppCard
          title="Personal Notifications"
          subtitle="Tap an unread notification to mark it read"
          headerRight={<Bell size={18} color={theme.colors.primary} />}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => {
                  if (!item.isRead) {
                    markReadMutation.mutate(item.id);
                  }
                }}
                style={[
                  styles.notifRow,
                  {
                    backgroundColor: item.isRead
                      ? theme.colors.surfaceMuted
                      : theme.colors.primaryLight,
                    borderRadius: theme.radius.md,
                    padding: 12,
                  },
                ]}
              >
                <View style={styles.notifHeader}>
                  <Text
                    style={[
                      theme.typography.bodyMedium,
                      { color: theme.colors.textPrimary, fontWeight: '600', flex: 1 },
                    ]}
                  >
                    {item.title}
                  </Text>
                  <StatusBadge
                    label={item.isRead ? 'Read' : 'New'}
                    tone={item.isRead ? 'neutral' : getStatusTone(item.priority ?? 'normal')}
                  />
                </View>
                <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
                  {item.message}
                </Text>
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  {(item.module ?? 'system').toUpperCase()} • {formatIsoDateShort(item.createdAt)}
                </Text>
              </Pressable>
            ))}
          </View>
        </AppCard>
      ) : (
        <EmptyState
          title="No Notifications Yet"
          description="Your HR alerts, leave updates, and request notices will appear here."
        />
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topLinks: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  flexHalf: {
    flex: 1,
  },
  notifRow: {
    gap: 4,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
