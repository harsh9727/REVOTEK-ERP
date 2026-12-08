import React, { useCallback, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Briefcase,
  Camera,
  Edit3,
  FileWarning,
  KeyRound,
  LogOut,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react-native';
import { updateMyHrProfileSchema } from '@revotek/shared';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { AppLoader } from '@/components/ui/AppLoader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import type { UserDeviceSessionItem } from '@/services/auth/auth.types';
import { essQueryKeys, essService } from '@/services/ess/ess.service';
import { getStatusTone } from '@/services/ess/ess.utils';
import { pickProfileImageFile } from '@/services/ess/file-helper';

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

function getInitials(fullName: string | null | undefined): string {
  if (!fullName) return 'RE';
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? '';
  const second = parts[1]?.[0] ?? '';
  return `${first}${second}`.toUpperCase() || 'RE';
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
  const queryClient = useQueryClient();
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
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Permitted self-edit modal
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editAltPhone, setEditAltPhone] = useState('');
  const [editPersonalEmail, setEditPersonalEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editEmergencyName, setEditEmergencyName] = useState('');
  const [editEmergencyPhone, setEditEmergencyPhone] = useState('');
  const [editEmergencyRel, setEditEmergencyRel] = useState('');
  const [editBloodGroup, setEditBloodGroup] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Restricted Profile Correction modal
  const [corrModalVisible, setCorrModalVisible] = useState(false);
  const [corrField, setCorrField] = useState('Work Location / Department / Name');
  const [corrDescription, setCorrDescription] = useState('');
  const [corrError, setCorrError] = useState<string | null>(null);
  const [submittingCorr, setSubmittingCorr] = useState(false);

  // Sessions state
  const [sessions, setSessions] = useState<UserDeviceSessionItem[] | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const isLoggingOut = status === 'loggingOut';
  const employee = hrProfile?.linked ? hrProfile.employee : null;
  const fallbackEmployee = user?.employee ?? null;

  const profileRequestsQuery = useQuery({
    queryKey: essQueryKeys.requests('profile_correction', 'all'),
    queryFn: () => essService.getMyEmployeeRequests({ category: 'profile_correction' }),
    staleTime: 30_000,
  });

  const handleRefreshProfile = useCallback(async () => {
    if (refreshingProfile) return;
    setRefreshingProfile(true);
    setProfileNotice(null);
    try {
      await Promise.all([
        refreshProfile(),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.requests('profile_correction', 'all') }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
      ]);
      setProfileNotice('Employee profile refreshed from Revotek ERP.');
    } catch (error) {
      const normalized = parseAxiosError(error);
      setProfileNotice(normalized.message);
    } finally {
      setRefreshingProfile(false);
    }
  }, [queryClient, refreshProfile, refreshingProfile]);

  const openEditModal = () => {
    if (!employee) return;
    setEditPhone(employee.phone ?? '');
    setEditAltPhone(employee.alternatePhone ?? '');
    setEditPersonalEmail(employee.personalEmail ?? '');
    setEditAddress(employee.address ?? '');
    setEditEmergencyName(employee.emergencyContactName ?? '');
    setEditEmergencyPhone(employee.emergencyContactPhone ?? '');
    setEditEmergencyRel(employee.emergencyContactRelationship ?? '');
    setEditBloodGroup(employee.bloodGroup ?? '');
    setEditError(null);
    setEditModalVisible(true);
  };

  const handleSavePersonalInfo = async () => {
    if (savingEdit) return;
    setEditError(null);

    const parsed = updateMyHrProfileSchema.safeParse({
      phone: editPhone.trim() || undefined,
      alternatePhone: editAltPhone.trim() || null,
      personalEmail: editPersonalEmail.trim() || null,
      address: editAddress.trim() || null,
      emergencyContactName: editEmergencyName.trim() || null,
      emergencyContactPhone: editEmergencyPhone.trim() || null,
      emergencyContactRelationship: editEmergencyRel.trim() || null,
      bloodGroup: editBloodGroup.trim() || null,
    });

    if (!parsed.success) {
      setEditError(parsed.error.issues[0]?.message ?? 'Please review the highlighted inputs.');
      return;
    }

    setSavingEdit(true);
    try {
      await essService.updateMyHrProfile(parsed.data);
      await refreshProfile();
      await queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard });
      setEditModalVisible(false);
      setProfileNotice('Personal profile information updated.');
    } catch (err) {
      setEditError(parseAxiosError(err).message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleUploadProfilePhoto = async () => {
    if (!employee || uploadingPhoto) return;
    setProfileNotice(null);
    setUploadingPhoto(true);
    try {
      const picked = await pickProfileImageFile();
      if (!picked) return;
      const asset = await essService.uploadPrivateMedia({
        category: 'employee_profile',
        relatedEntityType: 'employee',
        relatedEntityId: employee.id,
        file: picked,
      });
      await essService.updateMyHrProfile({ profileMediaId: asset.id });
      await Promise.all([
        refreshProfile(),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
      ]);
      setProfileNotice('Profile picture updated successfully.');
    } catch (err) {
      setProfileNotice(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitProfileCorrection = async () => {
    if (submittingCorr) return;
    setCorrError(null);
    if (corrField.trim().length < 2 || corrDescription.trim().length < 5) {
      setCorrError('Specify the restricted field and reason clearly (minimum 5 characters).');
      return;
    }

    setSubmittingCorr(true);
    try {
      await essService.createEmployeeRequest({
        category: 'profile_correction',
        subject: `Profile Correction: ${corrField.trim()}`,
        description: corrDescription.trim(),
        requestedDataJson: { targetField: corrField.trim() },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['ess', 'requests'] }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.dashboard }),
      ]);
      setCorrModalVisible(false);
      setCorrDescription('');
      setProfileNotice('Profile correction request submitted for HR verification.');
    } catch (err) {
      setCorrError(parseAxiosError(err).message);
    } finally {
      setSubmittingCorr(false);
    }
  };

  const handleLoadSessions = useCallback(async () => {
    if (loadingSessions) return;
    setLoadingSessions(true);
    setSessionError(null);
    try {
      const list = await listSessions();
      setSessions(list);
    } catch (error) {
      setSessionError(parseAxiosError(error).message);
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
              setSessionError(parseAxiosError(error).message);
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

  const recentCorrections = profileRequestsQuery.data ?? [];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={refreshingProfile}
          onRefresh={() => {
            void handleRefreshProfile();
          }}
          tintColor={theme.colors.primary}
        />
      }
    >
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

      {/* Employee Photo & Core Identity */}
      <AppCard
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
        <View style={styles.identityHeader}>
          {employee?.profilePhotoUrl ? (
            <Image
              source={{ uri: employee.profilePhotoUrl }}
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
              {user?.fullName ?? 'Employee Account'}
            </Text>
            <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
              {employee
                ? `${employee.employeeCode} • ${employee.designationName}`
                : fallbackEmployee
                  ? `${fallbackEmployee.employeeCode} • ${fallbackEmployee.designationName ?? 'Staff'}`
                  : 'Revotek ERP User'}
            </Text>
          </View>
        </View>

        <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.md }}>
          <InfoRow label="Work Email" value={user?.email ?? '—'} />
          <InfoRow label="Personal Email" value={employee?.personalEmail ?? '—'} />
          <InfoRow label="Mobile" value={employee?.phone ?? user?.phone ?? '—'} />
          <InfoRow label="Alternate Phone" value={employee?.alternatePhone ?? '—'} />
          <InfoRow label="Blood Group" value={employee?.bloodGroup ?? '—'} />
          <InfoRow label="Address" value={employee?.address ?? '—'} />
          <InfoRow
            label="Emergency Contact"
            value={
              employee?.emergencyContactName
                ? `${employee.emergencyContactName}${employee.emergencyContactPhone ? ` (${employee.emergencyContactPhone})` : ''}`
                : '—'
            }
          />
          <InfoRow label="Last Sign-In" value={formatHumanDate(user?.lastLoginAt)} />
        </View>

        {employee ? (
          <View style={styles.profileActions}>
            <AppButton
              title="Edit Personal Info"
              size="sm"
              variant="primary"
              style={styles.flexHalf}
              leftIcon={<Edit3 size={15} color={theme.colors.textInverse} />}
              onPress={openEditModal}
            />
            <AppButton
              title="Update Photo"
              size="sm"
              variant="outline"
              style={styles.flexHalf}
              loading={uploadingPhoto}
              leftIcon={<Camera size={15} color={theme.colors.primary} />}
              onPress={() => {
                void handleUploadProfilePhoto();
              }}
            />
          </View>
        ) : null}
      </AppCard>

      {/* HR Controlled Read-Only Employment Details */}
      <AppCard
        title="HR Employment Details (Read-Only)"
        subtitle="Controlled by HR administration"
        headerRight={<Briefcase size={18} color={theme.colors.primary} />}
        style={styles.spacer}
      >
        {employee ? (
          <View style={{ gap: theme.spacing.sm }}>
            <InfoRow label="Employee ID" value={employee.employeeCode} />
            <InfoRow label="Department" value={employee.departmentName} />
            <InfoRow label="Designation" value={employee.designationName} />
            <InfoRow
              label="Employment Type"
              value={employee.employmentType.replace('_', ' ')}
            />
            <InfoRow label="HR Status" value={employee.status.replace('_', ' ')} />
            <InfoRow label="Joining Date" value={employee.joiningDate} />
            <InfoRow label="Work Location" value={employee.workLocation ?? '—'} />
            <InfoRow label="Assigned Shift" value={employee.assignedShiftName ?? '—'} />
            <InfoRow
              label="Reporting Manager"
              value={employee.reportingManagerName ?? '—'}
            />

            <AppButton
              title="Request Restricted Profile Correction"
              size="sm"
              variant="outline"
              fullWidth
              leftIcon={<FileWarning size={15} color={theme.colors.primary} />}
              onPress={() => {
                setCorrError(null);
                setCorrModalVisible(true);
              }}
            />
          </View>
        ) : fallbackEmployee ? (
          <View style={{ gap: theme.spacing.sm }}>
            <InfoRow label="Employee Code" value={fallbackEmployee.employeeCode} />
            <InfoRow label="Department" value={fallbackEmployee.departmentName ?? '—'} />
            <InfoRow label="Designation" value={fallbackEmployee.designationName ?? '—'} />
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

      {/* Recent Profile Correction Requests */}
      {recentCorrections.length > 0 ? (
        <AppCard
          title="Profile Correction Requests"
          subtitle="Submitted for HR review"
          headerRight={
            <AppButton
              title="All Requests"
              size="sm"
              variant="ghost"
              onPress={() => router.push('/ess/requests')}
            />
          }
          style={styles.spacer}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {recentCorrections.slice(0, 3).map((req) => (
              <View
                key={req.id}
                style={[
                  styles.correctionRow,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    {req.subject}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    {req.requestNumber}
                    {req.hrRemarks ? ` • HR: ${req.hrRemarks}` : ''}
                  </Text>
                </View>
                <StatusBadge label={req.status} tone={getStatusTone(req.status)} />
              </View>
            ))}
          </View>
        </AppCard>
      ) : null}

      {/* Roles & Access Scope */}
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

      {/* Active Device Sessions */}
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
                      <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
                        Last seen: {formatHumanDate(session.lastSeenAt)}
                      </Text>
                      {session.ipAddress ? (
                        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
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

      {/* Security & Sign Out */}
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

      {/* Edit Permitted Personal Information Modal */}
      <Modal
        visible={editModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary, marginBottom: 4 }]}>
                Edit Personal Information
              </Text>
              <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginBottom: 12 }]}>
                Department, designation, joining date, and salary are HR-controlled.
              </Text>

              {editError ? (
                <View style={[styles.errorBanner, { backgroundColor: theme.colors.dangerBg, borderRadius: theme.radius.md, padding: 10, marginBottom: 12 }]}>
                  <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                    {editError}
                  </Text>
                </View>
              ) : null}

              <View style={{ gap: theme.spacing.md }}>
                <AppInput label="Mobile Phone" value={editPhone} onChangeText={setEditPhone} keyboardType="phone-pad" />
                <AppInput label="Alternate Phone" value={editAltPhone} onChangeText={setEditAltPhone} keyboardType="phone-pad" />
                <AppInput label="Personal Email" value={editPersonalEmail} onChangeText={setEditPersonalEmail} keyboardType="email-address" />
                <AppInput label="Current Address" value={editAddress} onChangeText={setEditAddress} />
                <AppInput label="Emergency Contact Name" value={editEmergencyName} onChangeText={setEditEmergencyName} />
                <AppInput label="Emergency Contact Phone" value={editEmergencyPhone} onChangeText={setEditEmergencyPhone} keyboardType="phone-pad" />
                <AppInput label="Relationship" value={editEmergencyRel} onChangeText={setEditEmergencyRel} />
                <AppInput label="Blood Group" value={editBloodGroup} onChangeText={setEditBloodGroup} />

                <View style={styles.profileActions}>
                  <AppButton
                    title="Cancel"
                    variant="outline"
                    style={styles.flexHalf}
                    onPress={() => setEditModalVisible(false)}
                    disabled={savingEdit}
                  />
                  <AppButton
                    title="Save Changes"
                    variant="primary"
                    style={styles.flexHalf}
                    loading={savingEdit}
                    onPress={() => {
                      void handleSavePersonalInfo();
                    }}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Restricted Field Correction Modal */}
      <Modal
        visible={corrModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCorrModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
            <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary, marginBottom: 4 }]}>
              Profile Correction Request
            </Text>
            <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginBottom: 12 }]}>
              Request HR verification for restricted fields (name, department, designation, joining date, work location).
            </Text>

            {corrError ? (
              <View style={[styles.errorBanner, { backgroundColor: theme.colors.dangerBg, borderRadius: theme.radius.md, padding: 10, marginBottom: 12 }]}>
                <Text style={[theme.typography.caption, { color: theme.colors.danger }]}>
                  {corrError}
                </Text>
              </View>
            ) : null}

            <View style={{ gap: theme.spacing.md }}>
              <AppInput
                label="Field Requiring Correction"
                value={corrField}
                onChangeText={setCorrField}
                required
              />
              <AppInput
                label="Requested Update & Reason"
                value={corrDescription}
                onChangeText={setCorrDescription}
                placeholder="Describe exact value to update..."
                required
              />
              <View style={styles.profileActions}>
                <AppButton
                  title="Cancel"
                  variant="outline"
                  style={styles.flexHalf}
                  onPress={() => setCorrModalVisible(false)}
                  disabled={submittingCorr}
                />
                <AppButton
                  title="Submit Request"
                  variant="primary"
                  style={styles.flexHalf}
                  loading={submittingCorr}
                  onPress={() => {
                    void handleSubmitProfileCorrection();
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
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
  identityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1,
  },
  avatarFallback: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCopy: {
    flex: 1,
    gap: 2,
  },
  profileActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  flexHalf: {
    flex: 1,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  correctionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flexCopy: {
    flex: 1,
    gap: 2,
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
  errorBanner: {
    width: '100%',
  },
});
