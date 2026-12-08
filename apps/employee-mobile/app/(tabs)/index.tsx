import React, { useCallback, useState } from 'react';
import {
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Briefcase,
  CalendarClock,
  CalendarDays,
  Clock,
  FileText,
  KeyRound,
  Megaphone,
  MessageSquarePlus,
  Wallet,
} from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppLoader } from '@/components/ui/AppLoader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import { essQueryKeys, essService } from '@/services/ess/ess.service';
import {
  ANNOUNCEMENT_CATEGORY_LABELS,
  formatIsoDateShort,
  formatIsoTimestampTime,
  formatMinutesToHours,
  getStatusTone,
} from '@/services/ess/ess.utils';

function getInitials(fullName: string | null | undefined): string {
  if (!fullName) return 'RE';
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? '';
  const second = parts[1]?.[0] ?? '';
  return `${first}${second}`.toUpperCase() || 'RE';
}

export default function HomeScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, hrProfile, hasPermission } = useAuth();
  const [refreshing, setRefreshing] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: essQueryKeys.dashboard,
    queryFn: () => essService.getMyDashboard(),
    staleTime: 30_000,
  });

  const notificationsQuery = useQuery({
    queryKey: essQueryKeys.notifications,
    queryFn: () => essService.getNotifications({ page: 1, pageSize: 3 }),
    staleTime: 30_000,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.notifications }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  const data = dashboardQuery.data;
  const employee = data?.employee ?? null;
  const linkedEmployee = hrProfile?.linked ? hrProfile.employee : null;
  const profilePhotoUrl = linkedEmployee?.profilePhotoUrl ?? null;
  const attendanceToday = data?.attendanceToday;
  const monthly = data?.monthlyAttendance ?? null;
  const leaves = data?.leaveBalancesSummary ?? [];
  const holidays = data?.upcomingHolidays ?? [];
  const announcements = data?.announcementsSummary;
  const recentNotifications = notificationsQuery.data?.items ?? [];

  if (dashboardQuery.isLoading && !data) {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Loading your Revotek workspace..." />
      </ScreenContainer>
    );
  }

  if (dashboardQuery.isError && !data) {
    const normalized = parseAxiosError(dashboardQuery.error);
    return (
      <ScreenContainer>
        <AppHeader title="Revotek Employee" subtitle="Dashboard" />
        <ErrorState
          title="Unable to Load Dashboard"
          description={normalized.message}
          requestId={normalized.requestId}
          retryLabel="Retry"
          onRetry={() => {
            void dashboardQuery.refetch();
          }}
        />
      </ScreenContainer>
    );
  }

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
        title="Revotek ESS"
        subtitle={
          employee
            ? `${employee.employeeCode} • ${employee.departmentName ?? 'Staff'}`
            : user?.email ?? 'Employee Workspace'
        }
        rightAction={
          <StatusBadge
            label={`${data?.notifications.unreadCount ?? 0} Alerts`}
            tone={(data?.notifications.unreadCount ?? 0) > 0 ? 'primary' : 'neutral'}
          />
        }
      />

      {user?.mustChangePassword ? (
        <AppCard
          title="Password Update Required"
          subtitle="Update your temporary password to unlock full access."
          style={styles.cardGap}
        >
          <AppButton
            title="Change Password Now"
            variant="primary"
            fullWidth
            leftIcon={<KeyRound size={18} color={theme.colors.textInverse} />}
            onPress={() => router.push('/settings/change-password')}
          />
        </AppCard>
      ) : null}

      {/* Employee Identity Hero Card */}
      <AppCard style={styles.cardGap}>
        <View style={styles.identityRow}>
          {profilePhotoUrl ? (
            <Image
              source={{ uri: profilePhotoUrl }}
              style={[styles.avatar, { borderColor: theme.colors.border }]}
            />
          ) : (
            <View
              style={[
                styles.avatarFallback,
                { backgroundColor: theme.colors.primary },
              ]}
            >
              <Text style={[theme.typography.sectionHeading, { color: theme.colors.textInverse }]}>
                {getInitials(employee?.fullName ?? user?.fullName)}
              </Text>
            </View>
          )}
          <View style={styles.identityCopy}>
            <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary }]}>
              {employee?.fullName ?? user?.fullName ?? 'Employee'}
            </Text>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              {employee?.designationName ?? 'Employee Account'}
            </Text>
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
              {employee
                ? `${employee.employeeCode}${employee.departmentName ? ` • ${employee.departmentName}` : ''}`
                : 'No linked HR employee profile'}
            </Text>
          </View>
          <AppButton
            title="Profile"
            size="sm"
            variant="outline"
            onPress={() => router.push('/(tabs)/profile')}
          />
        </View>
      </AppCard>

      {/* Today's Attendance Status */}
      <AppCard
        title="Today's Attendance"
        subtitle={attendanceToday?.attendanceDate ?? 'Today'}
        headerRight={
          <StatusBadge
            label={
              attendanceToday?.hasRecord
                ? (attendanceToday.status ?? 'Marked').replace('_', ' ').toUpperCase()
                : 'NOT CHECKED IN'
            }
            tone={
              attendanceToday?.hasRecord
                ? getStatusTone(attendanceToday.status ?? 'present')
                : 'neutral'
            }
          />
        }
        style={styles.cardGap}
      >
        <View style={styles.metricsGrid}>
          <MetricBox label="Check-In" value={formatIsoTimestampTime(attendanceToday?.checkInAt)} />
          <MetricBox label="Check-Out" value={formatIsoTimestampTime(attendanceToday?.checkOutAt)} />
          <MetricBox
            label="Worked"
            value={formatMinutesToHours(attendanceToday?.workMinutes)}
          />
        </View>
        <View style={styles.actionRow}>
          <AppButton
            title={
              attendanceToday?.canCheckIn
                ? 'Check In Now'
                : attendanceToday?.canCheckOut
                  ? 'Check Out Now'
                  : 'Open Attendance'
            }
            variant="primary"
            fullWidth
            leftIcon={<CalendarClock size={18} color={theme.colors.textInverse} />}
            onPress={() => router.push('/(tabs)/attendance')}
          />
        </View>
      </AppCard>

      {/* Quick Actions */}
      <AppCard
        title="Employee Self-Service"
        subtitle={
          (data?.pendingRequestsCount ?? 0) > 0
            ? `${data?.pendingRequestsCount} pending request(s)`
            : 'Quick workspace shortcuts'
        }
        style={styles.cardGap}
      >
        <View style={styles.shortcutGrid}>
          <ShortcutButton
            label="Leave"
            icon={<CalendarDays size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/leave')}
          />
          <ShortcutButton
            label="Payslips"
            icon={<Wallet size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/payslips')}
          />
          <ShortcutButton
            label="Documents"
            icon={<FileText size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/documents')}
          />
          <ShortcutButton
            label="Requests"
            icon={<MessageSquarePlus size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/requests')}
          />
          <ShortcutButton
            label="Schedule"
            icon={<Clock size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/schedule')}
          />
          <ShortcutButton
            label="Notices"
            icon={<Megaphone size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/ess/announcements')}
          />
        </View>
      </AppCard>

      {/* Monthly Attendance Summary */}
      <AppCard
        title="Monthly Attendance Summary"
        subtitle="Current calendar month"
        headerRight={<Briefcase size={18} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        {monthly ? (
          <View style={styles.metricsGrid}>
            <MetricBox label="Present" value={String(monthly.presentDays)} />
            <MetricBox label="Late" value={String(monthly.lateDays)} />
            <MetricBox label="Half Day" value={String(monthly.halfDays)} />
            <MetricBox label="Absent" value={String(monthly.absentDays)} />
          </View>
        ) : (
          <EmptyState
            title="No Monthly Summary Yet"
            description="Attendance totals will appear once your HR profile has attendance entries this month."
          />
        )}
      </AppCard>

      {/* Leave Balance Summary */}
      <AppCard
        title="Leave Balance Summary"
        subtitle={
          hasPermission('leave.read') ? 'Current year remaining quota' : 'Apply & track leaves'
        }
        headerRight={
          <AppButton
            title="Manage"
            size="sm"
            variant="ghost"
            onPress={() => router.push('/ess/leave')}
          />
        }
        style={styles.cardGap}
      >
        {leaves.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {leaves.map((bal) => (
              <View
                key={bal.leaveTypeId}
                style={[
                  styles.listRow,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    {bal.leaveTypeName}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {bal.isPaid ? 'Paid Leave' : 'Unpaid / LWP'}
                  </Text>
                </View>
                <StatusBadge
                  label={`${bal.remainingDays} days left`}
                  tone={bal.remainingDays > 0 ? 'success' : 'neutral'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No leave balance records initialized for the current year yet.
          </Text>
        )}
      </AppCard>

      {/* Upcoming Holidays */}
      <AppCard
        title="Upcoming Holidays"
        subtitle="Company & regional holiday calendar"
        headerRight={
          <AppButton
            title="Schedule"
            size="sm"
            variant="ghost"
            onPress={() => router.push('/ess/schedule')}
          />
        }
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
                    {hol.isOptional ? ' • Optional' : ''}
                  </Text>
                </View>
                <StatusBadge label={hol.holidayType.toUpperCase()} tone="info" />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No upcoming holidays scheduled.
          </Text>
        )}
      </AppCard>

      {/* Company Announcements Preview */}
      <AppCard
        title="Company Announcements"
        subtitle={`${announcements?.unreadCount ?? 0} unread notice(s)`}
        headerRight={
          <AppButton
            title="View All"
            size="sm"
            variant="ghost"
            onPress={() => router.push('/ess/announcements')}
          />
        }
        style={styles.cardGap}
      >
        {announcements && announcements.recent.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {announcements.recent.map((ann) => (
              <View
                key={ann.id}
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
                    {ann.title}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {ANNOUNCEMENT_CATEGORY_LABELS[
                      ann.category as keyof typeof ANNOUNCEMENT_CATEGORY_LABELS
                    ] ?? ann.category}{' '}
                    • {formatIsoDateShort(ann.publishedAt)}
                  </Text>
                </View>
                <StatusBadge
                  label={ann.isRead ? 'Read' : 'Unread'}
                  tone={ann.isRead ? 'neutral' : 'primary'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No active company announcements at this time.
          </Text>
        )}
      </AppCard>

      {/* Recent Notifications */}
      <AppCard
        title="Recent Notifications"
        subtitle="Personal HR & workflow alerts"
        headerRight={
          <AppButton
            title="Inbox"
            size="sm"
            variant="ghost"
            leftIcon={<Bell size={14} color={theme.colors.primary} />}
            onPress={() => router.push('/(tabs)/alerts')}
          />
        }
      >
        {recentNotifications.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {recentNotifications.map((item) => (
              <View
                key={item.id}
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
                    {item.title}
                  </Text>
                  <Text
                    numberOfLines={2}
                    style={[theme.typography.caption, { color: theme.colors.textSecondary }]}
                  >
                    {item.message}
                  </Text>
                </View>
                <StatusBadge
                  label={item.isRead ? 'Read' : 'New'}
                  tone={item.isRead ? 'neutral' : 'info'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            You are all caught up on notifications.
          </Text>
        )}
      </AppCard>
    </ScreenContainer>
  );
}

function MetricBox({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.metricBox,
        {
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: theme.radius.md,
          padding: theme.spacing.md,
        },
      ]}
    >
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
        {label}
      </Text>
      <Text
        style={[
          theme.typography.sectionHeading,
          { color: theme.colors.textPrimary, marginTop: 2 },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function ShortcutButton({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.JSX.Element;
  onPress: () => void;
}): React.JSX.Element {
  return (
    <AppButton
      title={label}
      size="sm"
      variant="outline"
      leftIcon={icon}
      style={styles.shortcutItem}
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
  },
  avatarFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    flexGrow: 1,
    minWidth: '28%',
  },
  actionRow: {
    marginTop: 12,
  },
  shortcutGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  shortcutItem: {
    minWidth: '47%',
    flexGrow: 1,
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
