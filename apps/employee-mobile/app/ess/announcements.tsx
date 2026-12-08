import React, { useCallback, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Megaphone, Pin } from 'lucide-react-native';
import {
  ANNOUNCEMENT_CATEGORIES,
  type AnnouncementCategory,
  type AnnouncementItem,
} from '@revotek/shared';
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
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  formatIsoDateShort,
  getAnnouncementPriorityTone,
} from '@/services/ess/ess.utils';

export default function AnnouncementsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [category, setCategory] = useState<AnnouncementCategory | 'all'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState<AnnouncementItem | null>(null);

  const feedQuery = useQuery({
    queryKey: essQueryKeys.announcements(category),
    queryFn: () => essService.getAnnouncements({ category }),
    staleTime: 30_000,
  });

  const markReadMutation = useMutation({
    mutationFn: (announcementId: string) => essService.markAnnouncementRead(announcementId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ess', 'announcements'] }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
      ]);
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ['ess', 'announcements'] });
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  const handleOpenAnnouncement = (item: AnnouncementItem) => {
    setSelected(item);
    if (!item.isRead) {
      markReadMutation.mutate(item.id);
    }
  };

  const feed = feedQuery.data;
  const items = feed?.items ?? [];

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
        title="Announcements"
        subtitle={`${feed?.unreadCount ?? 0} unread company notice(s)`}
        rightAction={
          <AppButton
            title="Back"
            size="sm"
            variant="ghost"
            leftIcon={<ArrowLeft size={16} color={theme.colors.textPrimary} />}
            onPress={() => router.back()}
          />
        }
      />

      <View style={styles.chipWrap}>
        <Pressable
          onPress={() => setCategory('all')}
          style={[
            styles.chip,
            {
              borderRadius: theme.radius.full,
              backgroundColor: category === 'all' ? theme.colors.primary : theme.colors.surface,
              borderColor: category === 'all' ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Text
            style={[
              theme.typography.caption,
              {
                color: category === 'all' ? theme.colors.textInverse : theme.colors.textSecondary,
                fontWeight: '600',
              },
            ]}
          >
            All Notices
          </Text>
        </Pressable>
        {ANNOUNCEMENT_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategory(cat)}
              style={[
                styles.chip,
                {
                  borderRadius: theme.radius.full,
                  backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                  borderColor: active ? theme.colors.primary : theme.colors.border,
                },
              ]}
            >
              <Text
                style={[
                  theme.typography.caption,
                  {
                    color: active ? theme.colors.textInverse : theme.colors.textSecondary,
                    fontWeight: '600',
                  },
                ]}
              >
                {ANNOUNCEMENT_CATEGORY_LABELS[cat]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {feedQuery.isLoading && !feed ? (
        <AppLoader message="Loading announcements..." />
      ) : feedQuery.isError && !feed ? (
        <ErrorState
          title="Unable to Load Announcements"
          description={parseAxiosError(feedQuery.error).message}
          onRetry={() => {
            void feedQuery.refetch();
          }}
        />
      ) : items.length > 0 ? (
        <AppCard
          title="Published Notices"
          subtitle="Published by HR & Administration"
          headerRight={<Megaphone size={18} color={theme.colors.primary} />}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => handleOpenAnnouncement(item)}
                style={[
                  styles.annRow,
                  {
                    backgroundColor: item.isRead ? theme.colors.surfaceMuted : theme.colors.primaryLight,
                    borderRadius: theme.radius.md,
                    padding: 12,
                  },
                ]}
              >
                <View style={styles.annHeader}>
                  <View style={styles.titleLeft}>
                    {item.isPinned ? <Pin size={14} color={theme.colors.primary} /> : null}
                    <Text
                      style={[
                        theme.typography.bodyMedium,
                        { color: theme.colors.textPrimary, fontWeight: '700', flexShrink: 1 },
                      ]}
                    >
                      {item.title}
                    </Text>
                  </View>
                  <StatusBadge
                    label={item.isRead ? 'Read' : 'New'}
                    tone={item.isRead ? 'neutral' : 'primary'}
                  />
                </View>
                <Text
                  numberOfLines={2}
                  style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}
                >
                  {item.body}
                </Text>
                <View style={styles.annFooter}>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {ANNOUNCEMENT_CATEGORY_LABELS[item.category]} •{' '}
                    {formatIsoDateShort(item.publishedAt ?? item.createdAt)}
                  </Text>
                  {item.priority !== 'normal' ? (
                    <StatusBadge
                      label={item.priority.toUpperCase()}
                      tone={getAnnouncementPriorityTone(item.priority)}
                    />
                  ) : null}
                </View>
              </Pressable>
            ))}
          </View>
        </AppCard>
      ) : (
        <EmptyState
          title="No Announcements Available"
          description="Published HR notices, policy updates, safety alerts, and holiday circulars will appear here."
        />
      )}

      {/* Announcement Detail Modal */}
      <Modal
        visible={Boolean(selected)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              {selected ? (
                <View style={{ gap: theme.spacing.md }}>
                  <View style={styles.annHeader}>
                    <StatusBadge
                      label={ANNOUNCEMENT_CATEGORY_LABELS[selected.category]}
                      tone="info"
                    />
                    <StatusBadge
                      label={selected.priority.toUpperCase()}
                      tone={getAnnouncementPriorityTone(selected.priority)}
                    />
                  </View>
                  <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary }]}>
                    {selected.title}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    Published {formatIsoDateShort(selected.publishedAt ?? selected.createdAt)}
                    {selected.createdByName ? ` • By ${selected.createdByName}` : ''}
                    {selected.expiresAt ? ` • Valid until ${formatIsoDateShort(selected.expiresAt)}` : ''}
                  </Text>
                  <Text style={[theme.typography.body, { color: theme.colors.textPrimary }]}>
                    {selected.body}
                  </Text>
                  <AppButton
                    title="Close"
                    variant="primary"
                    onPress={() => setSelected(null)}
                  />
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  annRow: {
    gap: 6,
  },
  annHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  titleLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  annFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '85%',
    padding: 20,
  },
});
