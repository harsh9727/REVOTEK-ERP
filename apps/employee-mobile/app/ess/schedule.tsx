import React, { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Calendar, Clock } from 'lucide-react-native';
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
  DAY_OF_WEEK_LABELS,
  formatIsoDateShort,
  getStatusTone,
} from '@/services/ess/ess.utils';

export default function ScheduleScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const scheduleQuery = useQuery({
    queryKey: essQueryKeys.schedule,
    queryFn: () => essService.getMySchedule(),
    staleTime: 60_000,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: essQueryKeys.schedule });
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  if (scheduleQuery.isLoading && !scheduleQuery.data) {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Loading work schedule..." />
      </ScreenContainer>
    );
  }

  if (scheduleQuery.isError && !scheduleQuery.data) {
    const err = parseAxiosError(scheduleQuery.error);
    return (
      <ScreenContainer>
        <AppHeader
          title="Work Schedule"
          subtitle="Assigned Shift & Holidays"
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
        <ErrorState
          title="Unable to Load Schedule"
          description={err.message}
          requestId={err.requestId}
          retryLabel="Retry"
          onRetry={() => {
            void scheduleQuery.refetch();
          }}
        />
      </ScreenContainer>
    );
  }

  const schedule = scheduleQuery.data;
  const shift = schedule?.shift ?? null;
  const weeklyOffSet = new Set(shift?.weeklyOffDays ?? []);
  const holidays = schedule?.holidays ?? [];
  const shiftChangeRequests = schedule?.shiftChangeRequests ?? [];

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
        title="Shift & Schedule"
        subtitle="Read-only HR assigned work schedule"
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

      {/* Assigned Shift Card */}
      <AppCard
        title={shift ? `${shift.name} (${shift.code})` : 'No Shift Assigned'}
        subtitle="Managed by HR Department"
        headerRight={<Clock size={18} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        {shift ? (
          <View style={{ gap: theme.spacing.sm }}>
            <RowItem label="Shift Timings" value={`${shift.startTime} — ${shift.endTime}`} />
            <RowItem label="Grace Period" value={`${shift.graceMinutes} mins`} />
            <RowItem label="Break Duration" value={`${shift.breakMinutes} mins`} />
            <RowItem
              label="Overtime Policy"
              value={
                shift.overtimeEnabled
                  ? `Enabled (${shift.overtimeRateMultiplier}x)`
                  : 'Standard Hours'
              }
            />
          </View>
        ) : (
          <EmptyState
            title="Shift Not Configured"
            description="Contact HR if an assigned work shift needs to be linked to your employee profile."
          />
        )}
      </AppCard>

      {/* Weekly Off & Working Days Grid */}
      {shift ? (
        <AppCard
          title="Weekly Pattern"
          subtitle="Assigned working days vs weekly off"
          style={styles.cardGap}
        >
          <View style={styles.weekGrid}>
            {DAY_OF_WEEK_LABELS.map((dayLabel, idx) => {
              const isOff = weeklyOffSet.has(idx);
              return (
                <View
                  key={dayLabel}
                  style={[
                    styles.dayPill,
                    {
                      backgroundColor: isOff
                        ? theme.colors.warningBg
                        : theme.colors.successBg,
                      borderRadius: theme.radius.md,
                    },
                  ]}
                >
                  <Text
                    style={[
                      theme.typography.caption,
                      {
                        fontWeight: '700',
                        color: isOff ? theme.colors.warning : theme.colors.success,
                      },
                    ]}
                  >
                    {dayLabel}
                  </Text>
                  <Text
                    style={[
                      theme.typography.caption,
                      { color: theme.colors.textSecondary, fontSize: 10 },
                    ]}
                  >
                    {isOff ? 'Off' : 'Work'}
                  </Text>
                </View>
              );
            })}
          </View>
        </AppCard>
      ) : null}

      {/* Holidays Schedule */}
      <AppCard
        title="Holiday Schedule"
        subtitle={`${holidays.length} holiday(s) for your department/company`}
        headerRight={<Calendar size={18} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        {holidays.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {holidays.map((hol) => (
              <View
                key={hol.id}
                style={[
                  styles.listRow,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    {hol.name}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {formatIsoDateShort(hol.holidayDate)}
                    {hol.description ? ` • ${hol.description}` : ''}
                  </Text>
                </View>
                <StatusBadge
                  label={hol.isOptional ? 'Optional' : hol.holidayType.toUpperCase()}
                  tone={hol.isOptional ? 'neutral' : 'info'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No holidays published for your scope yet.
          </Text>
        )}
      </AppCard>

      {/* Shift Change History */}
      <AppCard
        title="Shift Updates & Requests"
        subtitle="HR-reviewed shift transition log"
      >
        {shiftChangeRequests.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {shiftChangeRequests.map((req) => (
              <View
                key={req.id}
                style={[
                  styles.listRow,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    {req.requestedShiftName}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    Effective {req.effectiveDate} • {req.reason}
                  </Text>
                </View>
                <StatusBadge label={req.status} tone={getStatusTone(req.status)} />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No shift change requests on file. Employees cannot alter assigned shifts directly.
          </Text>
        )}
      </AppCard>
    </ScreenContainer>
  );
}

function RowItem({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View style={styles.rowItem}>
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
        {label}
      </Text>
      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  rowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  weekGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dayPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    gap: 2,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  flexCopy: {
    flex: 1,
    gap: 2,
  },
});
