import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { CalendarClock } from 'lucide-react-native';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';

export default function AttendanceScreen(): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <ScreenContainer>
      <AppHeader
        title="Attendance"
        subtitle="Daily Check-In & Leave"
        rightAction={<StatusBadge label="Upcoming Stage" tone="info" />}
      />

      <EmptyState
        icon={<CalendarClock size={28} color={theme.colors.primary} />}
        title="Attendance & Leave Tracking"
        description="Daily check-in/check-out, shift schedules, attendance history, and leave requests will be connected in an upcoming development stage."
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
