import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { Bell } from 'lucide-react-native';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

export default function AlertsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const { hasAnyPermission } = useAuth();
  const canReadAlerts = hasAnyPermission([
    'notifications.read',
    'notifications.view',
  ]);

  return (
    <ScreenContainer>
      <AppHeader
        title="Alerts"
        subtitle="Company & Task Notifications"
        rightAction={
          <StatusBadge
            label={canReadAlerts ? 'Role Authorized' : 'Access Restricted'}
            tone={canReadAlerts ? 'info' : 'neutral'}
          />
        }
      />

      <EmptyState
        icon={<Bell size={28} color={theme.colors.primary} />}
        title="Notifications Inbox"
        description={
          canReadAlerts
            ? 'Your role has access to notifications. Real-time task alerts, AMC reminders, and push delivery connect in Phase 3D.'
            : 'Your current Revotek ERP role does not grant notifications access. Contact an administrator if alert access is required.'
        }
        style={styles.spacer}
      />

      <AppCard
        title="Planned Capabilities"
        subtitle="Connected via Phase 2B Notification & Push APIs"
      >
        <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
          • Unread & priority operational alerts{'\n'}
          • Expo push device registration (opt-in){'\n'}
          • Deep links to tasks & leave approvals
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
