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
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarClock,
  MessageSquarePlus,
  Paperclip,
  Send,
  XCircle,
} from 'lucide-react-native';
import {
  EMPLOYEE_REQUEST_CATEGORIES,
  createEmployeeRequestSchema,
  type EmployeeRequestCategory,
  type EmployeeRequestItem,
} from '@revotek/shared';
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
  REQUEST_CATEGORY_LABELS,
  formatIsoDateShort,
  getRequestStatusTone,
} from '@/services/ess/ess.utils';

function isValidCategoryParam(raw: unknown): raw is EmployeeRequestCategory {
  return (
    typeof raw === 'string' &&
    (EMPLOYEE_REQUEST_CATEGORIES as readonly string[]).includes(raw)
  );
}

export default function EmployeeRequestsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hrProfile, user } = useAuth();
  const params = useLocalSearchParams<{ category?: string }>();

  const ownEmployeeId = hrProfile?.linked ? hrProfile.employee.id : (user?.employee?.id ?? null);

  const [categoryFilter, setCategoryFilter] = useState<EmployeeRequestCategory | 'all'>(
    isValidCategoryParam(params.category) ? params.category : 'all',
  );
  const [refreshing, setRefreshing] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // Create request modal state
  const [createVisible, setCreateVisible] = useState(isValidCategoryParam(params.category));
  const [newCategory, setNewCategory] = useState<EmployeeRequestCategory>(
    isValidCategoryParam(params.category) ? params.category : 'general_hr',
  );
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attachmentMediaId, setAttachmentMediaId] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Detail modal state
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');

  const requestsQuery = useQuery({
    queryKey: essQueryKeys.requests(categoryFilter, 'all'),
    queryFn: () => essService.getMyEmployeeRequests({ category: categoryFilter }),
    staleTime: 20_000,
  });

  const detailQuery = useQuery({
    queryKey: essQueryKeys.requestDetail(selectedRequestId ?? ''),
    queryFn: () => essService.getEmployeeRequestDetail(selectedRequestId!),
    enabled: Boolean(selectedRequestId),
  });

  const invalidateRequests = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['ess', 'requests'] }),
      queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
    ]);
  }, [queryClient]);

  const createMutation = useMutation({
    mutationFn: () =>
      essService.createEmployeeRequest({
        category: newCategory,
        subject: subject.trim(),
        description: description.trim(),
        attachmentMediaId,
      }),
    onSuccess: async (created) => {
      setCreateVisible(false);
      setSubject('');
      setDescription('');
      setAttachmentMediaId(null);
      setAttachmentName(null);
      setFormError(null);
      setBannerMessage(`Request ${created.requestNumber} submitted cleanly.`);
      await invalidateRequests();
    },
    onError: (err) => {
      setFormError(parseAxiosError(err).message);
    },
  });

  const commentMutation = useMutation({
    mutationFn: () =>
      essService.addEmployeeRequestComment(selectedRequestId!, {
        message: commentText.trim(),
      }),
    onSuccess: async () => {
      setCommentText('');
      await detailQuery.refetch();
    },
    onError: (err) => {
      setBannerMessage(parseAxiosError(err).message);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (requestId: string) => essService.cancelEmployeeRequest(requestId),
    onSuccess: async () => {
      setSelectedRequestId(null);
      setBannerMessage('Employee request cancelled.');
      await invalidateRequests();
    },
    onError: (err) => {
      setBannerMessage(parseAxiosError(err).message);
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invalidateRequests();
    } finally {
      setRefreshing(false);
    }
  }, [invalidateRequests]);

  const handleAttachFile = async () => {
    setFormError(null);
    setUploading(true);
    try {
      const picked = await pickSupportingDocumentFile();
      if (!picked) return;
      const asset = await essService.uploadPrivateMedia({
        category: 'employee_document',
        relatedEntityType: 'employee_request',
        relatedEntityId: ownEmployeeId ?? '00000000-0000-4000-8000-000000000000',
        file: picked,
      });
      setAttachmentMediaId(asset.id);
      setAttachmentName(asset.originalFilename);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitCreate = () => {
    if (createMutation.isPending) return;
    setFormError(null);
    const parsed = createEmployeeRequestSchema.safeParse({
      category: newCategory,
      subject,
      description,
      attachmentMediaId,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Please review required fields.');
      return;
    }
    createMutation.mutate();
  };

  const confirmCancel = (req: EmployeeRequestItem) => {
    const run = () => cancelMutation.mutate(req.id);
    if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
      if (globalThis.confirm(`Cancel request ${req.requestNumber}?`)) run();
      return;
    }
    Alert.alert('Cancel Request', `Cancel request ${req.requestNumber}?`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Cancel Request', style: 'destructive', onPress: run },
    ]);
  };

  const items = requestsQuery.data ?? [];
  const detail = detailQuery.data;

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
        title="Employee Requests"
        subtitle="HR Queries, Profile & Document Requests"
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
            { backgroundColor: theme.colors.infoBg, borderRadius: theme.radius.md, padding: 12, marginBottom: 16 },
          ]}
        >
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {bannerMessage}
          </Text>
        </View>
      ) : null}

      <View style={styles.topActions}>
        <AppButton
          title="New HR Request"
          variant="primary"
          style={styles.flexHalf}
          leftIcon={<MessageSquarePlus size={16} color={theme.colors.textInverse} />}
          onPress={() => {
            setFormError(null);
            setCreateVisible(true);
          }}
        />
        <AppButton
          title="Attendance Correction"
          variant="outline"
          style={styles.flexHalf}
          leftIcon={<CalendarClock size={16} color={theme.colors.primary} />}
          onPress={() => router.push('/(tabs)/attendance')}
        />
      </View>

      {/* Filter Chips */}
      <View style={styles.chipWrap}>
        <Pressable
          onPress={() => setCategoryFilter('all')}
          style={[
            styles.chip,
            {
              borderRadius: theme.radius.full,
              backgroundColor: categoryFilter === 'all' ? theme.colors.primary : theme.colors.surface,
              borderColor: categoryFilter === 'all' ? theme.colors.primary : theme.colors.border,
            },
          ]}
        >
          <Text
            style={[
              theme.typography.caption,
              {
                color: categoryFilter === 'all' ? theme.colors.textInverse : theme.colors.textSecondary,
                fontWeight: '600',
              },
            ]}
          >
            All Categories
          </Text>
        </Pressable>
        {EMPLOYEE_REQUEST_CATEGORIES.map((cat) => {
          const active = categoryFilter === cat;
          return (
            <Pressable
              key={cat}
              onPress={() => setCategoryFilter(cat)}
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
                {REQUEST_CATEGORY_LABELS[cat]}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {requestsQuery.isLoading && !requestsQuery.data ? (
        <AppLoader message="Loading your requests..." />
      ) : requestsQuery.isError && !requestsQuery.data ? (
        <ErrorState
          title="Unable to Load Requests"
          description={parseAxiosError(requestsQuery.error).message}
          onRetry={() => {
            void requestsQuery.refetch();
          }}
        />
      ) : (
        <AppCard title="My Requests" subtitle={`${items.length} request(s)`}>
          {items.length > 0 ? (
            <View style={{ gap: theme.spacing.sm }}>
              {items.map((req) => (
                <Pressable
                  key={req.id}
                  onPress={() => setSelectedRequestId(req.id)}
                  style={[
                    styles.reqCard,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                  ]}
                >
                  <View style={styles.reqHeader}>
                    <Text style={[theme.typography.caption, { color: theme.colors.primary, fontWeight: '700' }]}>
                      {req.requestNumber}
                    </Text>
                    <StatusBadge
                      label={req.status.replace('_', ' ')}
                      tone={getRequestStatusTone(req.status)}
                    />
                  </View>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600' }]}>
                    {req.subject}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {REQUEST_CATEGORY_LABELS[req.category]} • {formatIsoDateShort(req.createdAt)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <EmptyState
              title="No Requests Submitted"
              description="Submit a profile correction, document request, salary query, leave query, or general HR request above."
            />
          )}
        </AppCard>
      )}

      {/* Create Employee Request Modal */}
      <Modal
        visible={createVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCreateVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary, marginBottom: 12 }]}>
                Submit Employee Request
              </Text>

              {formError ? (
                <View style={[styles.banner, { backgroundColor: theme.colors.dangerBg, borderRadius: theme.radius.md, padding: 10, marginBottom: 12 }]}>
                  <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                    {formError}
                  </Text>
                </View>
              ) : null}

              <Text style={[theme.typography.label, { color: theme.colors.textPrimary, marginBottom: 6 }]}>
                Category *
              </Text>
              <View style={styles.chipWrap}>
                {EMPLOYEE_REQUEST_CATEGORIES.map((cat) => {
                  const selected = newCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setNewCategory(cat)}
                      style={[
                        styles.chip,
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
                          { color: selected ? theme.colors.primary : theme.colors.textPrimary, fontWeight: '600' },
                        ]}
                      >
                        {REQUEST_CATEGORY_LABELS[cat]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={{ gap: theme.spacing.md, marginTop: 10 }}>
                <AppInput
                  label="Subject"
                  value={subject}
                  onChangeText={setSubject}
                  placeholder="Concise summary of request"
                  required
                />
                <AppInput
                  label="Details / Description"
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Provide complete details for HR..."
                  required
                />

                <AppButton
                  title={attachmentName ? `Attached: ${attachmentName}` : 'Attach Supporting File (Optional)'}
                  size="sm"
                  variant="outline"
                  loading={uploading}
                  leftIcon={<Paperclip size={15} color={theme.colors.primary} />}
                  onPress={() => {
                    void handleAttachFile();
                  }}
                />

                <View style={styles.modalActions}>
                  <AppButton
                    title="Cancel"
                    variant="outline"
                    style={styles.flexHalf}
                    onPress={() => setCreateVisible(false)}
                    disabled={createMutation.isPending}
                  />
                  <AppButton
                    title="Submit"
                    variant="primary"
                    style={styles.flexHalf}
                    loading={createMutation.isPending}
                    onPress={handleSubmitCreate}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Request Detail & Thread Modal */}
      <Modal
        visible={Boolean(selectedRequestId)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedRequestId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              {detailQuery.isLoading ? (
                <AppLoader message="Loading request details..." />
              ) : detail ? (
                <View style={{ gap: theme.spacing.md }}>
                  <View style={styles.reqHeader}>
                    <Text style={[theme.typography.caption, { color: theme.colors.primary, fontWeight: '700' }]}>
                      {detail.request.requestNumber}
                    </Text>
                    <StatusBadge
                      label={detail.request.status.replace('_', ' ')}
                      tone={getRequestStatusTone(detail.request.status)}
                    />
                  </View>

                  <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary }]}>
                    {detail.request.subject}
                  </Text>
                  <Text style={[theme.typography.body, { color: theme.colors.textSecondary }]}>
                    {detail.request.description}
                  </Text>

                  {detail.request.hrRemarks ? (
                    <View style={[styles.banner, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 }]}>
                      <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
                        HR Remarks ({detail.request.reviewedByName ?? 'HR'})
                      </Text>
                      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary, marginTop: 2 }]}>
                        {detail.request.hrRemarks}
                      </Text>
                    </View>
                  ) : null}

                  <Text style={[theme.typography.label, { color: theme.colors.textPrimary }]}>
                    Updates & Replies ({detail.comments.length})
                  </Text>
                  {detail.comments.map((c) => (
                    <View
                      key={c.id}
                      style={[styles.banner, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 10 }]}
                    >
                      <Text style={[theme.typography.caption, { color: theme.colors.primary, fontWeight: '600' }]}>
                        {c.authorName} • {formatIsoDateShort(c.createdAt)}
                      </Text>
                      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, marginTop: 2 }]}>
                        {c.message}
                      </Text>
                    </View>
                  ))}

                  {detail.request.status === 'pending' || detail.request.status === 'in_review' ? (
                    <View style={{ gap: 8 }}>
                      <AppInput
                        label="Add Information"
                        value={commentText}
                        onChangeText={setCommentText}
                        placeholder="Reply to HR..."
                      />
                      <AppButton
                        title="Send Update"
                        size="sm"
                        variant="outline"
                        loading={commentMutation.isPending}
                        disabled={!commentText.trim()}
                        leftIcon={<Send size={14} color={theme.colors.primary} />}
                        onPress={() => commentMutation.mutate()}
                      />
                      <AppButton
                        title="Cancel Request"
                        size="sm"
                        variant="ghost"
                        loading={cancelMutation.isPending}
                        leftIcon={<XCircle size={14} color={theme.colors.danger} />}
                        onPress={() => confirmCancel(detail.request)}
                      />
                    </View>
                  ) : null}

                  <AppButton
                    title="Close"
                    variant="primary"
                    onPress={() => setSelectedRequestId(null)}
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
  banner: {
    width: '100%',
  },
  topActions: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  flexHalf: {
    flex: 1,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  reqCard: {
    gap: 4,
  },
  reqHeader: {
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
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
