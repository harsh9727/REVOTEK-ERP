import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  Building2,
  KeyRound,
  Settings,
  ShieldCheck,
  UserCheck,
} from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

export default function HomeScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const { user, hrProfile, roles, hasPermission, hasAnyPermission } = useAuth();

  const employeeCode = hrProfile?.linked
    ? hrProfile.employee.employeeCode
    : user?.employee?.employeeCode ?? null;
  const departmentName = hrProfile?.linked
    ? hrProfile.employee.departmentName
    : user?.employee?.departmentName ?? null;
  const designationName = hrProfile?.linked
    ? hrProfile.employee.designationName
    : user?.employee?.designationName ?? null;

  const canAccessTasks = hasPermission('tasks.read');
  const canAccessAttendance = hasPermission('attendance.read');
  const canAccessAlerts = hasAnyPermission([
    'notifications.read',
    'notifications.view',
  ]);

  return (
    <ScreenContainer>
      <AppHeader
        title={`Hello, ${user?.fullName ?? 'Employee'}`}
        subtitle={
          employeeCode
            ? `${employeeCode}${designationName ? ` • ${designationName}` : ''}`
            : user?.email ?? 'Revotek ERP Mobile'
        }
        rightAction={<StatusBadge label="Signed In" tone="success" />}
      />

      {user?.mustChangePassword ? (
        <AppCard
          title="Password Update Required"
          subtitle="Action required before accessing company workflows"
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

      <AppCard
        title="Employee Workspace"
        subtitle={departmentName ? `Department: ${departmentName}` : 'Authenticated Mobile Session'}
        headerRight={<Building2 size={20} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        <View style={styles.rolesWrap}>
          {roles.length > 0 ? (
            roles.map((role) => (
              <StatusBadge key={role.id} label={role.name} tone="primary" />
            ))
          ) : (
            <StatusBadge label="Standard Account" tone="neutral" />
          )}
        </View>
      </AppCard>

      <AppCard
        title="Module Access Readiness"
        subtitle="Permissions loaded from Revotek ERP backend"
        headerRight={<ShieldCheck size={20} color={theme.colors.success} />}
        style={styles.cardGap}
      >
        <View style={{ gap: theme.spacing.sm }}>
          <PermissionRow
            label="Tasks & Field Work Orders"
            granted={canAccessTasks}
            phaseLabel="Phase 3D"
          />
          <PermissionRow
            label="Attendance & Leave Self-Service"
            granted={canAccessAttendance}
            phaseLabel="Phase 3C"
          />
          <PermissionRow
            label="Operational Alerts Inbox"
            granted={canAccessAlerts}
            phaseLabel="Phase 3D"
          />
        </View>
      </AppCard>

      <AppCard
        title="Quick Actions"
        subtitle="Manage account, device sessions, and preferences"
      >
        <View style={{ gap: theme.spacing.sm }}>
          <AppButton
            title="View Employee Profile & Sessions"
            variant="primary"
            fullWidth
            leftIcon={<UserCheck size={18} color={theme.colors.textInverse} />}
            onPress={() => router.push('/(tabs)/profile')}
          />
          <AppButton
            title="Change Password"
            variant="outline"
            fullWidth
            leftIcon={<KeyRound size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/settings/change-password')}
          />
          <AppButton
            title="App Settings & Theme"
            variant="outline"
            fullWidth
            leftIcon={<Settings size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/settings')}
          />
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

function PermissionRow({
  label,
  granted,
  phaseLabel,
}: {
  label: string;
  granted: boolean;
  phaseLabel: string;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View
      style={[
        styles.milestoneRow,
        {
          backgroundColor: theme.colors.surfaceMuted,
          borderRadius: theme.radius.md,
          padding: theme.spacing.md,
        },
      ]}
    >
      <View style={styles.permissionCopy}>
        <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
          {label}
        </Text>
        <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
          UI connects in {phaseLabel}
        </Text>
      </View>
      <StatusBadge
        label={granted ? 'Authorized' : 'No Role Grant'}
        tone={granted ? 'success' : 'neutral'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  rolesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  milestoneRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  permissionCopy: {
    flex: 1,
    gap: 2,
  },
});
