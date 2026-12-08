import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { CalendarClock } from 'lucide-react-native';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

export default function AttendanceScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const { hasPermission } = useAuth();
  const canReadAttendance = hasPermission('attendance.read');

  return (
    <ScreenContainer>
      <AppHeader
        title="Attendance"
        subtitle="Daily Check-In & Leave"
        rightAction={
          <StatusBadge
            label={canReadAttendance ? 'Role Authorized' : 'Access Restricted'}
            tone={canReadAttendance ? 'info' : 'neutral'}
          />
        }
      />

      <EmptyState
        icon={<CalendarClock size={28} color={theme.colors.primary} />}
        title="Attendance & Leave Tracking"
        description={
          canReadAttendance
            ? 'Your role has access to attendance. Daily check-in/check-out, shift schedules, and leave self-service connect in Phase 3C.'
            : 'Your current Revotek ERP role does not grant attendance.read access. Contact an administrator if attendance access is required.'
        }
        style={styles.spacer}
      />

      <AppCard
        title="Planned Capabilities"
        subtitle="Connected via Phase 2B Attendance APIs"
      >
        <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
          • Daily office & field check-in / check-out{'\n'}
          • Monthly attendance & shift calendar{'\n'}
          • Leave balances and leave applications
        </Text>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  spacer: {
    marginBottom: 16,
  },
});
