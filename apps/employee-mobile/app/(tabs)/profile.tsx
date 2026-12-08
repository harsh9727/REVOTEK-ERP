import React, { useCallback, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Briefcase,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppLoader } from '@/components/ui/AppLoader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import type { UserDeviceSessionItem } from '@/services/auth/auth.types';

function formatHumanDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString();
}

function confirmAction(
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void,
): void {
  if (Platform.OS === 'web' && typeof globalThis.confirm === 'function') {
    if (globalThis.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: confirmLabel, style: 'destructive', onPress: onConfirm },
  ]);
}

function showInfoAlert(title: string, message: string): void {
  if (Platform.OS === 'web' && typeof globalThis.alert === 'function') {
    globalThis.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}

export default function ProfileScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const {
    status,
    user,
    hrProfile,
    roles,
    permissions,
    refreshProfile,
    listSessions,
    revokeSession,
    logout,
    logoutAll,
  } = useAuth();

  const [refreshingProfile, setRefreshingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [sessions, setSessions] = useState<UserDeviceSessionItem[] | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const isLoggingOut = status === 'loggingOut';

  const employee = hrProfile?.linked ? hrProfile.employee : null;
  const fallbackEmployee = user?.employee ?? null;

  const handleRefreshProfile = useCallback(async () => {
    if (refreshingProfile) return;
    setRefreshingProfile(true);
    setProfileNotice(null);
    try {
      await refreshProfile();
      setProfileNotice('Employee profile refreshed from Revotek ERP.');
    } catch (error) {
      const normalized = parseAxiosError(error);
      setProfileNotice(normalized.message);
    } finally {
      setRefreshingProfile(false);
    }
  }, [refreshProfile, refreshingProfile]);

  const handleLoadSessions = useCallback(async () => {
    if (loadingSessions) return;
    setLoadingSessions(true);
    setSessionError(null);
    try {
      const list = await listSessions();
      setSessions(list);
    } catch (error) {
      const normalized = parseAxiosError(error);
      setSessionError(normalized.message);
    } finally {
      setLoadingSessions(false);
    }
  }, [listSessions, loadingSessions]);

  const handleRevokeSession = useCallback(
    (session: UserDeviceSessionItem) => {
      confirmAction(
        'Revoke Device Session',
        `Revoke active session on "${session.deviceLabel ?? session.deviceType}"?`,
        'Revoke Session',
        () => {
          void (async () => {
            setRevokingSessionId(session.id);
            setSessionError(null);
            try {
              await revokeSession(session.id);
              const updated = await listSessions();
              setSessions(updated);
            } catch (error) {
              const normalized = parseAxiosError(error);
              setSessionError(normalized.message);
            } finally {
              setRevokingSessionId(null);
            }
          })();
        },
      );
    },
    [listSessions, revokeSession],
  );

  const handleSignOut = (): void => {
    confirmAction(
      'Sign Out',
      'Sign out of Revotek Employee on this device?',
      'Sign Out',
      () => {
        void (async () => {
          const result = await logout();
          if (result.warningMessage) {
            showInfoAlert('Signed Out Locally', result.warningMessage);
          }
        })();
      },
    );
  };

  const handleSignOutAll = (): void => {
    confirmAction(
      'Sign Out All Devices',
      'Revoke every active web and mobile session across all devices?',
      'Sign Out All',
      () => {
        void (async () => {
          const result = await logoutAll();
          if (result.warningMessage) {
            showInfoAlert('Signed Out Locally', result.warningMessage);
          }
        })();
      },
    );
  };

  return (
    <ScreenContainer>
      <AppHeader
        title="Profile"
        subtitle={user?.email ?? 'Revotek Employee Account'}
        rightAction={
          <StatusBadge
            label={user?.status === 'active' ? 'Active' : (user?.status ?? 'Unknown')}
            tone={user?.status === 'active' ? 'success' : 'warning'}
          />
        }
      />

      {profileNotice ? (
        <View
          style={[
            styles.noticeBanner,
            {
              backgroundColor: theme.colors.infoBg,
              borderRadius: theme.radius.md,
              padding: theme.spacing.md,
              marginBottom: theme.spacing.base,
            },
          ]}
        >
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {profileNotice}
          </Text>
        </View>
      ) : null}

      <AppCard
        title={user?.fullName ?? 'Employee Account'}
        subtitle={
          employee
            ? `${employee.employeeCode} • ${employee.designationName}`
            : fallbackEmployee
              ? `${fallbackEmployee.employeeCode} • ${fallbackEmployee.designationName ?? 'Staff'}`
              : 'Revotek ERP User'
        }
        headerRight={
          <AppButton
            title="Sync"
            size="sm"
            variant="ghost"
            loading={refreshingProfile}
            leftIcon={<RefreshCw size={15} color={theme.colors.primary} />}
            onPress={() => {
              void handleRefreshProfile();
            }}
          />
        }
        style={styles.spacer}
      >
        <View style={{ gap: theme.spacing.sm }}>
          <InfoRow label="Email" value={user?.email ?? '—'} />
          <InfoRow label="Phone" value={user?.phone ?? employee?.phone ?? '—'} />
          <InfoRow
            label="Last Sign-In"
            value={formatHumanDate(user?.lastLoginAt)}
          />
        </View>
      </AppCard>

      <AppCard
        title="HR & Employment Profile"
        subtitle="Verified from /api/v1/hr/me"
        headerRight={<Briefcase size={18} color={theme.colors.primary} />}
        style={styles.spacer}
      >
        {employee ? (
          <View style={{ gap: theme.spacing.sm }}>
            <InfoRow label="Employee Code" value={employee.employeeCode} />
            <InfoRow label="Department" value={employee.departmentName} />
            <InfoRow label="Designation" value={employee.designationName} />
            <InfoRow
              label="Employment Type"
              value={employee.employmentType.replace('_', ' ')}
            />
            <InfoRow label="HR Status" value={employee.status.replace('_', ' ')} />
            <InfoRow label="Joining Date" value={employee.joiningDate} />
            <InfoRow label="Work Location" value={employee.workLocation ?? '—'} />
            <InfoRow
              label="Assigned Shift"
              value={employee.assignedShiftName ?? '—'}
            />
            <InfoRow
              label="Reporting Manager"
              value={employee.reportingManagerName ?? '—'}
            />
          </View>
        ) : fallbackEmployee ? (
          <View style={{ gap: theme.spacing.sm }}>
            <InfoRow label="Employee Code" value={fallbackEmployee.employeeCode} />
            <InfoRow
              label="Department"
              value={fallbackEmployee.departmentName ?? '—'}
            />
            <InfoRow
              label="Designation"
              value={fallbackEmployee.designationName ?? '—'}
            />
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
              Summary from /auth/me. Tap Sync to reload full HR details.
            </Text>
          </View>
        ) : (
          <Text style={[theme.typography.body, { color: theme.colors.textSecondary }]}>
            Your user account is authenticated, but no linked HR employee record is currently assigned.
          </Text>
        )}
      </AppCard>

      <AppCard
        title="Roles & Access Scope"
        subtitle={`${permissions.length} permission${permissions.length === 1 ? '' : 's'} granted`}
        headerRight={<ShieldCheck size={18} color={theme.colors.success} />}
        style={styles.spacer}
      >
        <View style={styles.rolesWrap}>
          {roles.length > 0 ? (
            roles.map((role) => (
              <StatusBadge key={role.id} label={role.name} tone="primary" />
            ))
          ) : (
            <StatusBadge label="No Roles Assigned" tone="neutral" />
          )}
        </View>
      </AppCard>

      <AppCard
        title="Active Device Sessions"
        subtitle="Manage signed-in mobile and web sessions"
        headerRight={<Smartphone size={18} color={theme.colors.primary} />}
        style={styles.spacer}
      >
        <View style={{ gap: theme.spacing.md }}>
          <AppButton
            title={sessions ? 'Refresh Active Sessions' : 'Load Active Sessions'}
            variant="outline"
            fullWidth
            loading={loadingSessions}
            onPress={() => {
              void handleLoadSessions();
            }}
          />

          {sessionError ? (
            <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
              {sessionError}
            </Text>
          ) : null}

          {loadingSessions && !sessions ? (
            <AppLoader message="Loading device sessions..." />
          ) : null}

          {sessions ? (
            sessions.length === 0 ? (
              <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                No active device sessions returned.
              </Text>
            ) : (
              <View style={{ gap: theme.spacing.sm }}>
                {sessions.map((session) => (
                  <View
                    key={session.id}
                    style={[
                      styles.sessionRow,
                      {
                        backgroundColor: theme.colors.surfaceMuted,
                        borderRadius: theme.radius.md,
                        padding: theme.spacing.md,
                      },
                    ]}
                  >
                    <View style={styles.sessionMeta}>
                      <View style={styles.sessionTitleRow}>
                        <Text
                          style={[
                            theme.typography.bodyMedium,
                            { color: theme.colors.textPrimary, fontWeight: '600' },
                          ]}
                        >
                          {session.deviceLabel ?? session.deviceType}
                        </Text>
                        {session.isCurrent ? (
                          <StatusBadge label="This Device" tone="success" />
                        ) : null}
                      </View>
                      <Text
                        style={[
                          theme.typography.caption,
                          { color: theme.colors.textSecondary },
                        ]}
                      >
                        Last seen: {formatHumanDate(session.lastSeenAt)}
                      </Text>
                      {session.ipAddress ? (
                        <Text
                          style={[
                            theme.typography.caption,
                            { color: theme.colors.textMuted },
                          ]}
                        >
                          IP: {session.ipAddress}
                        </Text>
                      ) : null}
                    </View>
                    {!session.isCurrent ? (
                      <AppButton
                        title="Revoke"
                        size="sm"
                        variant="outline"
                        loading={revokingSessionId === session.id}
                        disabled={revokingSessionId !== null}
                        leftIcon={<Trash2 size={14} color={theme.colors.danger} />}
                        onPress={() => handleRevokeSession(session)}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            )
          ) : null}
        </View>
      </AppCard>

      <AppCard
        title="Security & App Preferences"
        subtitle="Manage password, theme, and sign-out controls"
      >
        <View style={{ gap: theme.spacing.sm }}>
          <AppButton
            title="Change Password"
            variant="outline"
            fullWidth
            leftIcon={<KeyRound size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/settings/change-password')}
            disabled={isLoggingOut}
          />
          <AppButton
            title="App Settings & Theme"
            variant="outline"
            fullWidth
            leftIcon={<Settings size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/settings')}
            disabled={isLoggingOut}
          />
          <AppButton
            title="Sign Out"
            variant="primary"
            fullWidth
            loading={isLoggingOut}
            disabled={isLoggingOut}
            leftIcon={<LogOut size={18} color={theme.colors.textInverse} />}
            onPress={handleSignOut}
          />
          <AppButton
            title="Sign Out All Devices"
            variant="ghost"
            fullWidth
            disabled={isLoggingOut}
            onPress={handleSignOutAll}
          />
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

function InfoRow({
  label,
  value,
}: {
  label: string;
  value: string;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View style={styles.infoRow}>
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
        {label}
      </Text>
      <Text
        style={[
          theme.typography.bodyMedium,
          { color: theme.colors.textPrimary, fontWeight: '500', textAlign: 'right', flexShrink: 1 },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  spacer: {
    marginBottom: 16,
  },
  noticeBanner: {
    width: '100%',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  rolesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sessionMeta: {
    flex: 1,
    gap: 2,
  },
  sessionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
});
