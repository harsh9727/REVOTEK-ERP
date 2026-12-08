import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { ClipboardCheck } from 'lucide-react-native';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

export default function TasksScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const { hasPermission } = useAuth();
  const canReadTasks = hasPermission('tasks.read');

  return (
    <ScreenContainer>
      <AppHeader
        title="Tasks"
        subtitle="Field Service & Work Orders"
        rightAction={
          <StatusBadge
            label={canReadTasks ? 'Role Authorized' : 'Access Restricted'}
            tone={canReadTasks ? 'info' : 'neutral'}
          />
        }
      />

      <EmptyState
        icon={<ClipboardCheck size={28} color={theme.colors.primary} />}
        title="Tasks & Field Workflows"
        description={
          canReadTasks
            ? 'Your role has access to tasks. Assigned service tasks, preventive AMC visits, checklists, and site execution connect in Phase 3D.'
            : 'Your current Revotek ERP role does not grant tasks.read access. Contact an administrator if field task access is required.'
        }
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
