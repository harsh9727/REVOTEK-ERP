import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { ClipboardCheck } from 'lucide-react-native';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';

export default function TasksScreen(): React.JSX.Element {
  const { theme } = useTheme();

  return (
    <ScreenContainer>
      <AppHeader
        title="Tasks"
        subtitle="Field Service & Work Orders"
        rightAction={<StatusBadge label="Upcoming Stage" tone="info" />}
      />

      <EmptyState
        icon={<ClipboardCheck size={28} color={theme.colors.primary} />}
        title="Tasks & Field Workflows"
        description="Assigned service tasks, preventive AMC visits, checklists, and site execution tools will be connected to the ERP API in an upcoming development stage."
        style={styles.spacer}
      />

      <AppCard
        title="Planned Capabilities"
        subtitle="Connected via Phase 2B Task & AMC APIs"
      >
        <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
          • Assigned field & office tasks list{'\n'}
          • Site check-in, checklists & completion reports{'\n'}
          • AMC preventive visit tracking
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
