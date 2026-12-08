import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, Paperclip, XCircle } from 'lucide-react-native';
import type { LeaveRequestItem } from '@revotek/shared';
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
import { pickSupportingDocumentFile } from '@/services/ess/file-helper';
import {
  formatIsoDateShort,
  getStatusTone,
  validateLeaveApplicationDates,
} from '@/services/ess/ess.utils';

const LEAVE_STATUS_FILTERS = ['all', 'pending', 'approved', 'rejected', 'cancelled'] as const;

export default function LeaveScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hrProfile, user, hasPermission } = useAuth();

  const canReadLeave = hasPermission('leave.read');
  const canCreateLeave = hasPermission('leave.create');
  const employeeId = hrProfile?.linked ? hrProfile.employee.id : (user?.employee?.id ?? null);

  const [statusFilter, setStatusFilter] = useState<(typeof LEAVE_STATUS_FILTERS)[number]>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Apply modal state
  const [applyModalVisible, setApplyModalVisible] = useState(false);
  const [selectedLeaveTypeId, setSelectedLeaveTypeId] = useState<string>('');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] = useState<'first_half' | 'second_half'>('first_half');
  const [reason, setReason] = useState('');
  const [supportingMediaId, setSupportingMediaId] = useState<string | null>(null);
  const [supportingFileName, setSupportingFileName] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail modal state
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequestItem | null>(null);

  const typesQuery = useQuery({
    queryKey: essQueryKeys.leaveTypes,
    queryFn: () => essService.getLeaveTypes(),
    enabled: canReadLeave,
  });

  const balancesQuery = useQuery({
    queryKey: essQueryKeys.leaveBalances,
    queryFn: () => essService.getLeaveBalances(),
    enabled: canReadLeave,
  });

  const requestsQuery = useQuery({
    queryKey: essQueryKeys.leaveRequests(statusFilter),
    queryFn: () => essService.getLeaveRequests(statusFilter),
    enabled: canReadLeave,
  });

  const invalidateLeaveQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: essQueryKeys.leaveBalances }),
      queryClient.invalidateQueries({ queryKey: ['ess', 'leave', 'requests'] }),
      queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
    ]);
  }, [queryClient]);

  const applyMutation = useMutation({
    mutationFn: async () => {
      if (!employeeId) {
        throw new Error('No linked employee record found.');
      }
      return essService.createLeaveRequest({
        employeeId,
        leaveTypeId: selectedLeaveTypeId,
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        isHalfDay,
        halfDaySession: isHalfDay ? halfDaySession : null,
        supportingMediaId,
        reason: reason.trim(),
      });
    },
    onSuccess: async () => {
      setApplyModalVisible(false);
      setReason('');
      setSupportingMediaId(null);
      setSupportingFileName(null);
      setFormError(null);
      setBannerMessage('Leave application submitted for approval.');
      await invalidateLeaveQueries();
    },
    onError: (err) => {
      setFormError(parseAxiosError(err).message);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (requestId: string) => essService.cancelLeaveRequest(requestId),
    onSuccess: async () => {
      setSelectedRequest(null);
      setBannerMessage('Leave request cancelled cleanly.');
      await invalidateLeaveQueries();
    },
    onError: (err) => {
      setBannerMessage(parseAxiosError(err).message);
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invalidateLeaveQueries();
    } finally {
      setRefreshing(false);
    }
  }, [invalidateLeaveQueries]);

  const leaveTypes = typesQuery.data ?? [];
  const activeType = leaveTypes.find((t) => t.id === selectedLeaveTypeId) ?? leaveTypes[0] ?? null;

  const openApplyModal = () => {
    if (!selectedLeaveTypeId && leaveTypes[0]) {
      setSelectedLeaveTypeId(leaveTypes[0].id);
    }
    setFormError(null);
    setApplyModalVisible(true);
  };

  const handleAttachDoc = async () => {
    setFormError(null);
    setUploadingDoc(true);
    try {
      const picked = await pickSupportingDocumentFile();
      if (!picked) return;
      const asset = await essService.uploadPrivateMedia({
        category: 'leave_supporting_doc',
        relatedEntityType: 'leave_request',
        relatedEntityId: '00000000-0000-4000-8000-000000000000',
        file: picked,
      });
      setSupportingMediaId(asset.id);
      setSupportingFileName(asset.originalFilename);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmitLeave = () => {
    if (applyMutation.isPending) return;
    if (!activeType) {
      setFormError('Select a leave type.');
      return;
    }
    const validationErr = validateLeaveApplicationDates({
      startDate,
      endDate,
      isHalfDay,
      allowHalfDay: activeType.allowHalfDay,
      halfDaySession: isHalfDay ? halfDaySession : null,
      requiresDocument: activeType.requiresDocument,
      supportingMediaId,
      reason,
    });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }
    if (!selectedLeaveTypeId) {
      setSelectedLeaveTypeId(activeType.id);
    }
    applyMutation.mutate();
  };

  const confirmCancelLeave = (item: LeaveRequestItem) => {
    const run = () => cancelMutation.mutate(item.id);
    if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
      if (globalThis.confirm(`Cancel leave request (${item.startDate} to ${item.endDate})?`)) {
        run();
      }
      return;
    }
    Alert.alert(
      'Cancel Leave Request',
      `Cancel ${item.leaveTypeName} (${item.startDate} to ${item.endDate})?`,
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Cancel Request', style: 'destructive', onPress: run },
      ],
    );
  };

  if (!canReadLeave) {
    return (
      <ScreenContainer>
        <AppHeader
          title="Leave Management"
          subtitle="Employee Leave Self-Service"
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
        <EmptyState
          title="Leave Access Not Enabled"
          description="Your current Revotek role does not include leave.read permission. Submit an Employee Request or contact HR if leave self-service access is required."
        />
      </ScreenContainer>
    );
  }

  if (balancesQuery.isLoading && !balancesQuery.data) {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Loading leave balances and history..." />
      </ScreenContainer>
    );
  }

  if (balancesQuery.isError && !balancesQuery.data) {
    const err = parseAxiosError(balancesQuery.error);
    return (
      <ScreenContainer>
        <AppHeader
          title="Leave Management"
          subtitle="Employee Leave Self-Service"
          rightAction={
            <AppButton
              title="Back"
              size="sm"
              variant="ghost"
              onPress={() => router.back()}
            />
          }
        />
        <ErrorState
          title="Unable to Load Leave Data"
          description={err.message}
          requestId={err.requestId}
          onRetry={() => {
            void invalidateLeaveQueries();
          }}
        />
      </ScreenContainer>
    );
  }

  const balances = balancesQuery.data ?? [];
  const requests = requestsQuery.data ?? [];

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
        title="Leave Management"
        subtitle="Balances, Applications & History"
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

      {bannerMessage ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: theme.colors.infoBg,
              borderRadius: theme.radius.md,
              padding: theme.spacing.md,
              marginBottom: theme.spacing.base,
            },
          ]}
        >
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {bannerMessage}
          </Text>
        </View>
      ) : null}

      {canCreateLeave && employeeId ? (
        <AppButton
          title="Apply for Leave"
          variant="primary"
          fullWidth
          style={styles.cardGap}
          leftIcon={<CalendarPlus size={18} color={theme.colors.textInverse} />}
          onPress={openApplyModal}
        />
      ) : null}

      {/* Leave Balances */}
      <AppCard
        title="Leave Balances"
        subtitle="Authoritative yearly balances from HR"
        style={styles.cardGap}
      >
        {balances.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {balances.map((bal) => (
              <View
                key={bal.id}
                style={[
                  styles.balanceRow,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    {bal.leaveTypeName} ({bal.leaveTypeCode})
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    Allocated: {bal.allocatedDays} • Used: {bal.usedDays}
                  </Text>
                </View>
                <StatusBadge
                  label={`${bal.remainingDays} left`}
                  tone={bal.remainingDays > 0 ? 'success' : 'neutral'}
                />
              </View>
            ))}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No leave balances allocated for the current year.
          </Text>
        )}
      </AppCard>

      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {LEAVE_STATUS_FILTERS.map((st) => {
          const active = statusFilter === st;
          return (
            <Pressable
              key={st}
              onPress={() => setStatusFilter(st)}
              style={[
                styles.filterChip,
                {
                  borderRadius: theme.radius.full,
                  backgroundColor: active
                    ? theme.colors.primary
                    : theme.colors.surface,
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
                    textTransform: 'capitalize',
                  },
                ]}
              >
                {st}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Leave History */}
      <AppCard title="Leave Application History" subtitle={`${requests.length} record(s)`}>
        {requests.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {requests.map((req) => (
              <Pressable
                key={req.id}
                onPress={() => setSelectedRequest(req)}
                style={[
                  styles.historyItem,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.historyHeader}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600' }]}>
                    {req.leaveTypeName}
                  </Text>
                  <StatusBadge label={req.status} tone={getStatusTone(req.status)} />
                </View>
                <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                  {req.startDate} to {req.endDate} ({req.totalDays} day(s)
                  {req.isHalfDay ? ` • ${req.halfDaySession?.replace('_', ' ')}` : ''})
                </Text>
                {req.reviewRemarks ? (
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    HR Note: {req.reviewRemarks}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : (
          <EmptyState
            title="No Leave Applications"
            description="No leave requests match this status filter."
          />
        )}
      </AppCard>

      {/* Apply Leave Modal */}
      <Modal
        visible={applyModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setApplyModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary, marginBottom: 12 }]}>
                Apply for Leave
              </Text>

              {formError ? (
                <View style={[styles.errorBox, { backgroundColor: theme.colors.dangerBg, borderRadius: theme.radius.md, padding: 10, marginBottom: 12 }]}>
                  <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                    {formError}
                  </Text>
                </View>
              ) : null}

              <Text style={[theme.typography.label, { color: theme.colors.textPrimary, marginBottom: 6 }]}>
                Leave Type *
              </Text>
              <View style={styles.chipWrap}>
                {leaveTypes.filter((lt) => lt.isActive).map((lt) => {
                  const selected = (selectedLeaveTypeId || leaveTypes[0]?.id) === lt.id;
                  return (
                    <Pressable
                      key={lt.id}
                      onPress={() => setSelectedLeaveTypeId(lt.id)}
                      style={[
                        styles.filterChip,
                        {
                          borderRadius: theme.radius.md,
                          backgroundColor: selected ? theme.colors.primaryLight : theme.colors.surfaceMuted,
                          borderColor: selected ? theme.colors.primary : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          theme.typography.caption,
                          {
                            color: selected ? theme.colors.primary : theme.colors.textPrimary,
                            fontWeight: '600',
                          },
                        ]}
                      >
                        {lt.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ gap: theme.spacing.md, marginTop: 12 }}>
                <AppInput
                  label="Start Date (YYYY-MM-DD)"
                  value={startDate}
                  onChangeText={setStartDate}
                  placeholder="2026-12-10"
                  required
                />
                <AppInput
                  label="End Date (YYYY-MM-DD)"
                  value={endDate}
                  onChangeText={setEndDate}
                  placeholder="2026-12-10"
                  required
                />

                {activeType?.allowHalfDay ? (
                  <View style={{ gap: 8 }}>
                    <AppButton
                      title={isHalfDay ? 'Half-Day Leave: ON' : 'Full-Day Leave (Tap for Half-Day)'}
                      size="sm"
                      variant={isHalfDay ? 'secondary' : 'outline'}
                      onPress={() => setIsHalfDay((prev) => !prev)}
                    />
                    {isHalfDay ? (
                      <View style={styles.halfRow}>
                        <AppButton
                          title="First Half"
                          size="sm"
                          variant={halfDaySession === 'first_half' ? 'primary' : 'outline'}
                          style={styles.flexHalf}
                          onPress={() => setHalfDaySession('first_half')}
                        />
                        <AppButton
                          title="Second Half"
                          size="sm"
                          variant={halfDaySession === 'second_half' ? 'primary' : 'outline'}
                          style={styles.flexHalf}
                          onPress={() => setHalfDaySession('second_half')}
                        />
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <AppInput
                  label="Reason"
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Enter leave reason"
                  required
                />

                <AppButton
                  title={
                    supportingFileName
                      ? `Attached: ${supportingFileName}`
                      : activeType?.requiresDocument
                        ? 'Attach Supporting Document (Required)'
                        : 'Attach Supporting Document (Optional)'
                  }
                  size="sm"
                  variant="outline"
                  loading={uploadingDoc}
                  leftIcon={<Paperclip size={16} color={theme.colors.primary} />}
                  onPress={() => {
                    void handleAttachDoc();
                  }}
                />

                <View style={styles.modalActions}>
                  <AppButton
                    title="Cancel"
                    variant="outline"
                    style={styles.flexHalf}
                    onPress={() => setApplyModalVisible(false)}
                    disabled={applyMutation.isPending}
                  />
                  <AppButton
                    title="Submit Leave"
                    variant="primary"
                    style={styles.flexHalf}
                    loading={applyMutation.isPending}
                    onPress={handleSubmitLeave}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Leave Detail Modal */}
      <Modal
        visible={Boolean(selectedRequest)}
        animationType="fade"
        transparent
        onRequestClose={() => setSelectedRequest(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            {selectedRequest ? (
              <View style={{ gap: theme.spacing.md }}>
                <View style={styles.historyHeader}>
                  <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary }]}>
                    {selectedRequest.leaveTypeName}
                  </Text>
                  <StatusBadge label={selectedRequest.status} tone={getStatusTone(selectedRequest.status)} />
                </View>
                <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
                  Dates: {selectedRequest.startDate} to {selectedRequest.endDate} ({selectedRequest.totalDays} day(s))
                </Text>
                <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                  Reason: {selectedRequest.reason}
                </Text>
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  Approval Stage: {selectedRequest.approvalStage.replace('_', ' ')}
                </Text>
                {selectedRequest.managerRemarks ? (
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    Manager Remarks: {selectedRequest.managerRemarks}
                  </Text>
                ) : null}
                {selectedRequest.reviewRemarks ? (
                  <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                    HR Review Remarks: {selectedRequest.reviewRemarks}
                  </Text>
                ) : null}
                <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                  Submitted: {formatIsoDateShort(selectedRequest.createdAt)}
                </Text>

                {selectedRequest.status === 'pending' && canCreateLeave ? (
                  <AppButton
                    title="Cancel Leave Request"
                    variant="outline"
                    loading={cancelMutation.isPending}
                    leftIcon={<XCircle size={16} color={theme.colors.danger} />}
                    onPress={() => confirmCancelLeave(selectedRequest)}
                  />
                ) : null}

                <AppButton
                  title="Close"
                  variant="primary"
                  onPress={() => setSelectedRequest(null)}
                />
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  banner: {
    width: '100%',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  flexCopy: {
    flex: 1,
    gap: 2,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  historyItem: {
    gap: 4,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '88%',
    padding: 20,
  },
  errorBox: {
    width: '100%',
  },
  halfRow: {
    flexDirection: 'row',
    gap: 8,
  },
  flexHalf: {
    flex: 1,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
