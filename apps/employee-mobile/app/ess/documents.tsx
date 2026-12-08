import React, { useCallback, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, FileText, FolderKanban, MessageSquarePlus } from 'lucide-react-native';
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
import { formatIsoDateShort, getStatusTone } from '@/services/ess/ess.utils';

export default function DocumentsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission, hasAnyPermission } = useAuth();

  const canReadHrDocs = hasPermission('employee_documents.read');
  const canReadDmsDocs = hasAnyPermission(['dms.read', 'documents.read']);

  const [tab, setTab] = useState<'hr' | 'company'>('hr');
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const hrDocsQuery = useQuery({
    queryKey: essQueryKeys.hrDocuments,
    queryFn: () => essService.getMyHrDocuments(),
    enabled: canReadHrDocs,
    staleTime: 60_000,
  });

  const dmsDocsQuery = useQuery({
    queryKey: essQueryKeys.dmsDocuments,
    queryFn: () => essService.getCompanyDmsDocuments(),
    enabled: canReadDmsDocs,
    staleTime: 60_000,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: essQueryKeys.hrDocuments }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dmsDocuments }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  const handleDownloadHrDoc = async (docId: string, title: string) => {
    if (downloadingKey) return;
    setDownloadingKey(docId);
    setStatusMessage(null);
    try {
      await essService.downloadHrDocument(docId, `${title}.pdf`);
      setStatusMessage(`Prepared "${title}" for viewing/sharing.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadDmsDoc = async (docId: string, title: string, extFallback?: string) => {
    if (downloadingKey) return;
    setDownloadingKey(docId);
    setStatusMessage(null);
    try {
      await essService.downloadDmsDocument(docId, `${title}.${extFallback ?? 'pdf'}`);
      setStatusMessage(`Prepared "${title}" for viewing/sharing.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setDownloadingKey(null);
    }
  };

  const activeQuery = tab === 'hr' ? hrDocsQuery : dmsDocsQuery;
  const activePerm = tab === 'hr' ? canReadHrDocs : canReadDmsDocs;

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
        title="Documents Center"
        subtitle="Authorized HR Docs & Company Policies"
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

      {statusMessage ? (
        <View
          style={[
            styles.banner,
            { backgroundColor: theme.colors.infoBg, borderRadius: theme.radius.md, padding: 12, marginBottom: 16 },
          ]}
        >
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {statusMessage}
          </Text>
        </View>
      ) : null}

      {/* Category Switcher */}
      <View style={styles.tabRow}>
        <AppButton
          title="My HR Documents"
          size="sm"
          variant={tab === 'hr' ? 'primary' : 'outline'}
          style={styles.flexHalf}
          onPress={() => setTab('hr')}
        />
        <AppButton
          title="Company Policies & DMS"
          size="sm"
          variant={tab === 'company' ? 'primary' : 'outline'}
          style={styles.flexHalf}
          onPress={() => setTab('company')}
        />
      </View>

      <AppButton
        title="View Monthly Salary Slips"
        size="sm"
        variant="outline"
        fullWidth
        style={styles.cardGap}
        leftIcon={<FileText size={16} color={theme.colors.primary} />}
        onPress={() => router.push('/ess/payslips')}
      />

      {!activePerm ? (
        <EmptyState
          title="Document Access Restricted"
          description="Your current Revotek role does not include permission for this document section."
          style={styles.cardGap}
        />
      ) : activeQuery.isLoading && !activeQuery.data ? (
        <AppLoader message="Loading authorized documents..." />
      ) : activeQuery.isError && !activeQuery.data ? (
        <ErrorState
          title="Unable to Load Documents"
          description={parseAxiosError(activeQuery.error).message}
          onRetry={() => {
            void activeQuery.refetch();
          }}
        />
      ) : tab === 'hr' ? (
        <AppCard
          title="Personal HR Documents"
          subtitle={`${(hrDocsQuery.data ?? []).length} document(s)`}
          headerRight={<FileText size={18} color={theme.colors.primary} />}
          style={styles.cardGap}
        >
          {(hrDocsQuery.data ?? []).length > 0 ? (
            <View style={{ gap: theme.spacing.sm }}>
              {(hrDocsQuery.data ?? []).map((doc) => (
                <View
                  key={doc.id}
                  style={[
                    styles.docRow,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                  ]}
                >
                  <View style={styles.flexCopy}>
                    <View style={styles.titleRow}>
                      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600', flexShrink: 1 }]}>
                        {doc.title}
                      </Text>
                      <StatusBadge
                        label={doc.verificationStatus}
                        tone={getStatusTone(doc.verificationStatus)}
                      />
                    </View>
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      {doc.documentType.replace('_', ' ')} • Added {formatIsoDateShort(doc.createdAt)}
                      {doc.expiryDate ? ` • Exp: ${doc.expiryDate}` : ''}
                    </Text>
                  </View>
                  {doc.mediaAssetId ? (
                    <AppButton
                      title="Open"
                      size="sm"
                      variant="outline"
                      loading={downloadingKey === doc.id}
                      leftIcon={<Download size={14} color={theme.colors.primary} />}
                      onPress={() => {
                        void handleDownloadHrDoc(doc.id, doc.title);
                      }}
                    />
                  ) : (
                    <StatusBadge label="No File" tone="neutral" />
                  )}
                </View>
              ))}
            </View>
          ) : (
            <EmptyState
              title="No HR Documents Found"
              description="Uploaded HR letters, onboarding IDs, and certificates will appear here."
            />
          )}
        </AppCard>
      ) : (
        <AppCard
          title="Company Policies & Shared Documents"
          subtitle={`${(dmsDocsQuery.data ?? []).length} accessible DMS document(s)`}
          headerRight={<FolderKanban size={18} color={theme.colors.primary} />}
          style={styles.cardGap}
        >
          {(dmsDocsQuery.data ?? []).length > 0 ? (
            <View style={{ gap: theme.spacing.sm }}>
              {(dmsDocsQuery.data ?? []).map((doc) => (
                <View
                  key={doc.id}
                  style={[
                    styles.docRow,
                    { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                  ]}
                >
                  <View style={styles.flexCopy}>
                    <View style={styles.titleRow}>
                      <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary, fontWeight: '600', flexShrink: 1 }]}>
                        {doc.title}
                      </Text>
                      <StatusBadge label={doc.categoryName ?? doc.documentType} tone="info" />
                    </View>
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      {doc.documentNumber} • Updated {formatIsoDateShort(doc.updatedAt)}
                      {doc.fileName ? ` • ${doc.fileName}` : ''}
                    </Text>
                  </View>
                  <AppButton
                    title="Open"
                    size="sm"
                    variant="outline"
                    loading={downloadingKey === doc.id}
                    leftIcon={<Download size={14} color={theme.colors.primary} />}
                    onPress={() => {
                      void handleDownloadDmsDoc(doc.id, doc.title, doc.mimeType?.split('/')[1]);
                    }}
                  />
                </View>
              ))}
            </View>
          ) : (
            <EmptyState
              title="No Company Policies Published Yet"
              description="Company policies, handbooks, and shared HR notices published in DMS will appear here."
            />
          )}
        </AppCard>
      )}

      <AppCard title="Need an Official Letter?" subtitle="Request NOC, Bonafide, or Experience Letter from HR">
        <AppButton
          title="Submit Document Request"
          variant="outline"
          fullWidth
          leftIcon={<MessageSquarePlus size={16} color={theme.colors.primary} />}
          onPress={() =>
            router.push({ pathname: '/ess/requests', params: { category: 'document_request' } })
          }
        />
      </AppCard>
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
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  flexHalf: {
    flex: 1,
  },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexCopy: {
    flex: 1,
    gap: 4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
});
