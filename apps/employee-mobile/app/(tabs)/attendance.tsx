import React, { useCallback, useMemo, useRef, useState } from 'react';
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
import {
  CalendarClock,
  Clock,
  Edit3,
  LogIn,
  LogOut,
  MapPin,
} from 'lucide-react-native';
import { createMyAttendanceCorrectionRequestSchema } from '@revotek/shared';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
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
  buildMonthlyAttendanceCalendar,
  createClientIdempotencyKey,
  formatIsoTimestampTime,
  formatMinutesToHours,
  getCurrentMonthRange,
  getStatusTone,
} from '@/services/ess/ess.utils';
import { captureForegroundAttendanceLocation } from '@/services/ess/location-helper';

export default function AttendanceScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();

  const [monthOffset, setMonthOffset] = useState(0);
  const monthMeta = useMemo(() => {
    const now = new Date();
    return getCurrentMonthRange(new Date(now.getFullYear(), now.getMonth() + monthOffset, 1));
  }, [monthOffset]);

  const [isFieldVisit, setIsFieldVisit] = useState(false);
  const [punchNotes, setPunchNotes] = useState('');
  const [punchMessage, setPunchMessage] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Correction modal state
  const [corrModalVisible, setCorrModalVisible] = useState(false);
  const [corrDate, setCorrDate] = useState(new Date().toISOString().slice(0, 10));
  const [corrStatus, setCorrStatus] = useState<'present' | 'late' | 'half_day' | 'wfh'>('present');
  const [corrReason, setCorrReason] = useState('');
  const [corrError, setCorrError] = useState<string | null>(null);

  // Prevents accidental duplicate submissions for the same punch action
  const pendingCheckInKeyRef = useRef<string | null>(null);
  const pendingCheckOutKeyRef = useRef<string | null>(null);

  const todayQuery = useQuery({
    queryKey: essQueryKeys.attendanceToday,
    queryFn: () => essService.getMyTodayAttendance(),
    staleTime: 20_000,
  });

  const recordsQuery = useQuery({
    queryKey: essQueryKeys.attendanceRecords(monthMeta.fromDate, monthMeta.toDate),
    queryFn: () =>
      essService.getMyAttendanceRecords({
        fromDate: monthMeta.fromDate,
        toDate: monthMeta.toDate,
        pageSize: 60,
      }),
    staleTime: 30_000,
  });

  const scheduleQuery = useQuery({
    queryKey: essQueryKeys.schedule,
    queryFn: () => essService.getMySchedule(),
    staleTime: 60_000,
  });

  const correctionsQuery = useQuery({
    queryKey: essQueryKeys.attendanceCorrections,
    queryFn: () => essService.getMyCorrectionRequests(),
    staleTime: 30_000,
  });

  const canReadLeave = hasPermission('leave.read');
  const leaveRequestsQuery = useQuery({
    queryKey: essQueryKeys.leaveRequests('approved'),
    queryFn: () => essService.getLeaveRequests('approved'),
    enabled: canReadLeave,
    staleTime: 60_000,
  });

  const refreshAttendanceData = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: essQueryKeys.attendanceToday }),
      queryClient.invalidateQueries({
        queryKey: essQueryKeys.attendanceRecords(monthMeta.fromDate, monthMeta.toDate),
      }),
      queryClient.invalidateQueries({ queryKey: essQueryKeys.attendanceCorrections }),
      queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
    ]);
  }, [monthMeta.fromDate, monthMeta.toDate, queryClient]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAttendanceData();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAttendanceData]);

  const checkInMutation = useMutation({
    mutationFn: async () => {
      if (!pendingCheckInKeyRef.current) {
        pendingCheckInKeyRef.current = createClientIdempotencyKey();
      }
      const loc = await captureForegroundAttendanceLocation();
      setLocationNotice(loc.explanation);

      return essService.checkInMe({
        isFieldVisit,
        notes: punchNotes,
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracyMeters: loc.accuracyMeters,
        altitudeMeters: loc.altitudeMeters,
        isMockLocation: loc.isMockLocation,
        capturedAt: loc.capturedAt,
        idempotencyKey: pendingCheckInKeyRef.current,
      });
    },
    onSuccess: async () => {
      pendingCheckInKeyRef.current = null;
      setPunchNotes('');
      setPunchMessage('Checked in successfully using server timestamp.');
      await refreshAttendanceData();
    },
    onError: (err) => {
      pendingCheckInKeyRef.current = null;
      setPunchMessage(parseAxiosError(err).message);
    },
  });

  const checkOutMutation = useMutation({
    mutationFn: async () => {
      if (!pendingCheckOutKeyRef.current) {
        pendingCheckOutKeyRef.current = createClientIdempotencyKey();
      }
      const loc = await captureForegroundAttendanceLocation();
      setLocationNotice(loc.explanation);

      return essService.checkOutMe({
        expectedUpdatedAt: todayQuery.data?.record?.updatedAt ?? null,
        notes: punchNotes,
        latitude: loc.latitude,
        longitude: loc.longitude,
        accuracyMeters: loc.accuracyMeters,
        altitudeMeters: loc.altitudeMeters,
        isMockLocation: loc.isMockLocation,
        capturedAt: loc.capturedAt,
        idempotencyKey: pendingCheckOutKeyRef.current,
      });
    },
    onSuccess: async () => {
      pendingCheckOutKeyRef.current = null;
      setPunchNotes('');
      setPunchMessage('Checked out successfully.');
      await refreshAttendanceData();
    },
    onError: (err) => {
      pendingCheckOutKeyRef.current = null;
      setPunchMessage(parseAxiosError(err).message);
    },
  });

  const correctionMutation = useMutation({
    mutationFn: () => {
      const parsed = createMyAttendanceCorrectionRequestSchema.safeParse({
        attendanceDate: corrDate.trim(),
        requestedStatus: corrStatus,
        reason: corrReason.trim(),
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Invalid correction details.');
      }
      return essService.createMyCorrectionRequest(parsed.data);
    },
    onSuccess: async () => {
      setCorrModalVisible(false);
      setCorrReason('');
      setCorrError(null);
      setPunchMessage('Attendance correction request submitted for manager review.');
      await refreshAttendanceData();
    },
    onError: (err) => {
      setCorrError(err instanceof Error ? err.message : parseAxiosError(err).message);
    },
  });

  const today = todayQuery.data;
  const records = useMemo(() => recordsQuery.data ?? [], [recordsQuery.data]);
  const holidays = useMemo(
    () => scheduleQuery.data?.holidays ?? [],
    [scheduleQuery.data?.holidays],
  );
  const weeklyOffDays = useMemo(
    () => today?.shift?.weeklyOffDays ?? scheduleQuery.data?.shift?.weeklyOffDays ?? [0],
    [scheduleQuery.data?.shift?.weeklyOffDays, today?.shift?.weeklyOffDays],
  );

  const calendarCells = useMemo(
    () =>
      buildMonthlyAttendanceCalendar({
        year: monthMeta.year,
        monthIndex: monthMeta.monthIndex,
        records,
        holidays,
        leaveRequests: leaveRequestsQuery.data ?? [],
        weeklyOffDays,
      }),
    [
      holidays,
      leaveRequestsQuery.data,
      monthMeta.monthIndex,
      monthMeta.year,
      records,
      weeklyOffDays,
    ],
  );

  const monthCounts = useMemo(() => {
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    let leave = 0;
    let totalMinutes = 0;
    for (const r of records) {
      if (r.status === 'present' || r.status === 'wfh') present += 1;
      else if (r.status === 'late') late += 1;
      else if (r.status === 'half_day') halfDay += 1;
      else if (r.status === 'absent') absent += 1;
      else if (r.status === 'on_leave') leave += 1;
      totalMinutes += Number(r.workMinutes ?? 0);
    }
    return { present, late, halfDay, absent, leave, totalMinutes };
  }, [records]);

  if (todayQuery.isLoading && !today) {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Loading attendance status..." />
      </ScreenContainer>
    );
  }

  if (todayQuery.isError && !today) {
    const err = parseAxiosError(todayQuery.error);
    return (
      <ScreenContainer>
        <AppHeader title="Attendance" subtitle="Daily Check-In & History" />
        <ErrorState
          title="Unable to Load Attendance"
          description={err.message}
          requestId={err.requestId}
          onRetry={() => {
            void refreshAttendanceData();
          }}
        />
      </ScreenContainer>
    );
  }

  const corrections = correctionsQuery.data ?? [];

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
        title="Attendance"
        subtitle={today?.shift ? `Shift: ${today.shift.name} (${today.shift.startTime}–${today.shift.endTime})` : 'Daily Check-In & History'}
        rightAction={
          <StatusBadge
            label={
              today?.record
                ? today.record.status.replace('_', ' ').toUpperCase()
                : 'NOT MARKED'
            }
            tone={today?.record ? getStatusTone(today.record.status) : 'neutral'}
          />
        }
      />

      {punchMessage ? (
        <View style={[styles.banner, { backgroundColor: theme.colors.infoBg, borderRadius: theme.radius.md, padding: 12, marginBottom: 12 }]}>
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {punchMessage}
          </Text>
        </View>
      ) : null}

      {locationNotice ? (
        <View style={[styles.banner, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12, marginBottom: 12 }]}>
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            {locationNotice}
          </Text>
        </View>
      ) : null}

      {/* Today's Punch Controls */}
      <AppCard
        title="Today's Attendance Action"
        subtitle={today?.attendanceDate ?? 'Today'}
        headerRight={<CalendarClock size={18} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        {!today?.linked ? (
          <EmptyState
            title="Employee Record Required"
            description="Your user account is not linked to an employee profile yet."
          />
        ) : (
          <View style={{ gap: theme.spacing.md }}>
            <View style={styles.punchGrid}>
              <StatPill label="Check-In" value={formatIsoTimestampTime(today.record?.checkInAt)} />
              <StatPill label="Check-Out" value={formatIsoTimestampTime(today.record?.checkOutAt)} />
              <StatPill label="Hours" value={formatMinutesToHours(today.record?.workMinutes)} />
            </View>

            <AppButton
              title={isFieldVisit ? 'Mode: Field Visit (Foreground GPS)' : 'Mode: Office Attendance'}
              size="sm"
              variant={isFieldVisit ? 'secondary' : 'outline'}
              leftIcon={<MapPin size={15} color={isFieldVisit ? theme.colors.textInverse : theme.colors.primary} />}
              onPress={() => setIsFieldVisit((prev) => !prev)}
            />

            <AppInput
              label="Attendance Notes (Optional)"
              value={punchNotes}
              onChangeText={setPunchNotes}
              placeholder="Location note or shift remark"
            />

            <View style={styles.punchButtons}>
              <AppButton
                title="Check In"
                variant="primary"
                style={styles.flexHalf}
                disabled={!today.canCheckIn || checkInMutation.isPending || checkOutMutation.isPending}
                loading={checkInMutation.isPending}
                leftIcon={<LogIn size={16} color={theme.colors.textInverse} />}
                onPress={() => checkInMutation.mutate()}
              />
              <AppButton
                title="Check Out"
                variant="outline"
                style={styles.flexHalf}
                disabled={!today.canCheckOut || checkOutMutation.isPending || checkInMutation.isPending}
                loading={checkOutMutation.isPending}
                leftIcon={<LogOut size={16} color={theme.colors.primary} />}
                onPress={() => checkOutMutation.mutate()}
              />
            </View>

            <View style={styles.punchButtons}>
              <AppButton
                title="Shift & Holidays"
                size="sm"
                variant="ghost"
                style={styles.flexHalf}
                leftIcon={<Clock size={15} color={theme.colors.primary} />}
                onPress={() => router.push('/ess/schedule')}
              />
              <AppButton
                title="Request Correction"
                size="sm"
                variant="ghost"
                style={styles.flexHalf}
                leftIcon={<Edit3 size={15} color={theme.colors.primary} />}
                onPress={() => {
                  setCorrError(null);
                  setCorrModalVisible(true);
                }}
              />
            </View>
          </View>
        )}
      </AppCard>

      {/* Monthly Summary */}
      <AppCard
        title={monthMeta.monthLabel}
        subtitle={`Total Worked: ${formatMinutesToHours(monthCounts.totalMinutes)}`}
        headerRight={
          <View style={styles.monthNav}>
            <AppButton title="Prev" size="sm" variant="ghost" onPress={() => setMonthOffset((m) => m - 1)} />
            <AppButton
              title="Next"
              size="sm"
              variant="ghost"
              disabled={monthOffset >= 0}
              onPress={() => setMonthOffset((m) => m + 1)}
            />
          </View>
        }
        style={styles.cardGap}
      >
        <View style={styles.punchGrid}>
          <StatPill label="Present" value={String(monthCounts.present)} />
          <StatPill label="Late" value={String(monthCounts.late)} />
          <StatPill label="Half" value={String(monthCounts.halfDay)} />
          <StatPill label="Leave" value={String(monthCounts.leave)} />
          <StatPill label="Absent" value={String(monthCounts.absent)} />
        </View>

        <View style={styles.calendarGrid}>
          {calendarCells.map((cell) => {
            const bgColor =
              cell.kind === 'present' || cell.kind === 'wfh'
                ? theme.colors.successBg
                : cell.kind === 'late' || cell.kind === 'half_day'
                  ? theme.colors.warningBg
                  : cell.kind === 'absent'
                    ? theme.colors.dangerBg
                    : cell.kind === 'holiday' || cell.kind === 'on_leave'
                      ? theme.colors.infoBg
                      : theme.colors.surfaceMuted;
            const textColor =
              cell.kind === 'present' || cell.kind === 'wfh'
                ? theme.colors.success
                : cell.kind === 'late' || cell.kind === 'half_day'
                  ? theme.colors.warning
                  : cell.kind === 'absent'
                    ? theme.colors.danger
                    : cell.kind === 'holiday' || cell.kind === 'on_leave'
                      ? theme.colors.info
                      : theme.colors.textMuted;
            return (
              <View
                key={cell.dateStr}
                style={[styles.calendarCell, { backgroundColor: bgColor, borderRadius: theme.radius.sm }]}
              >
                <Text style={[theme.typography.caption, { color: textColor, fontWeight: '700' }]}>
                  {cell.day}
                </Text>
              </View>
            );
          })}
        </View>
      </AppCard>

      {/* Attendance History List */}
      <AppCard
        title="Attendance History"
        subtitle={`${records.length} record(s) in ${monthMeta.monthLabel}`}
        style={styles.cardGap}
      >
        {recordsQuery.isLoading && records.length === 0 ? (
          <AppLoader message="Loading attendance history..." />
        ) : records.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {records.map((rec) => (
              <View
                key={rec.id}
                style={[
                  styles.listRow,
                  { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600' }]}>
                    {rec.attendanceDate}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    In: {formatIsoTimestampTime(rec.checkInAt)} • Out:{' '}
                    {formatIsoTimestampTime(rec.checkOutAt)} •{' '}
                    {formatMinutesToHours(rec.workMinutes)}
                  </Text>
                </View>
                <StatusBadge label={rec.status.replace('_', ' ')} tone={getStatusTone(rec.status)} />
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            title="No Records Found"
            description={`No attendance logs recorded for ${monthMeta.monthLabel}.`}
          />
        )}
      </AppCard>

      {/* Correction History */}
      <AppCard
        title="Attendance Corrections"
        subtitle={`${corrections.length} request(s)`}
      >
        {corrections.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {corrections.map((c) => (
              <View
                key={c.id}
                style={[
                  styles.listRow,
                  { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600' }]}>
                    {c.attendanceDate} → {c.requestedStatus.replace('_', ' ')}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    {c.reason}
                  </Text>
                  {c.reviewRemarks ? (
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      Review: {c.reviewRemarks}
                    </Text>
                  ) : null}
                </View>
                <StatusBadge label={c.status} tone={getStatusTone(c.status)} />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No attendance correction requests submitted yet.
          </Text>
        )}
      </AppCard>

      {/* Correction Request Modal */}
      <Modal
        visible={corrModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCorrModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary, marginBottom: 12 }]}>
                Request Attendance Correction
              </Text>

              {corrError ? (
                <View style={[styles.banner, { backgroundColor: theme.colors.dangerBg, borderRadius: theme.radius.md, padding: 10, marginBottom: 12 }]}>
                  <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                    {corrError}
                  </Text>
                </View>
              ) : null}

              <View style={{ gap: theme.spacing.md }}>
                <AppInput
                  label="Attendance Date (YYYY-MM-DD)"
                  value={corrDate}
                  onChangeText={setCorrDate}
                  required
                />

                <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
                  Requested Status *
                </Text>
                <View style={styles.chipWrap}>
                  {(['present', 'late', 'half_day', 'wfh'] as const).map((st) => (
                    <Pressable
                      key={st}
                      onPress={() => setCorrStatus(st)}
                      style={[
                        styles.chip,
                        {
                          borderRadius: theme.radius.md,
                          backgroundColor: corrStatus === st ? theme.colors.primaryLight : theme.colors.surfaceMuted,
                          borderColor: corrStatus === st ? theme.colors.primary : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          theme.typography.caption,
                          {
                            color: corrStatus === st ? theme.colors.primary : theme.colors.textPrimary,
                            fontWeight: '600',
                          },
                        ]}
                      >
                        {st.replace('_', ' ').toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <AppInput
                  label="Reason"
                  value={corrReason}
                  onChangeText={setCorrReason}
                  placeholder="Explain punch issue or field visit"
                  required
                />

                <View style={styles.punchButtons}>
                  <AppButton
                    title="Cancel"
                    variant="outline"
                    style={styles.flexHalf}
                    onPress={() => setCorrModalVisible(false)}
                    disabled={correctionMutation.isPending}
                  />
                  <AppButton
                    title="Submit"
                    variant="primary"
                    style={styles.flexHalf}
                    loading={correctionMutation.isPending}
                    onPress={() => {
                      if (!correctionMutation.isPending) {
                        correctionMutation.mutate();
                      }
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

function StatPill({ label, value }: { label: string; value: string }): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View style={[styles.statPill, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 10 }]}>
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>{label}</Text>
      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '700' }]}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  banner: {
    width: '100%',
  },
  punchGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statPill: {
    flexGrow: 1,
    minWidth: '28%',
    alignItems: 'center',
  },
  punchButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  flexHalf: {
    flex: 1,
  },
  monthNav: {
    flexDirection: 'row',
    gap: 4,
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  calendarCell: {
    width: 34,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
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
