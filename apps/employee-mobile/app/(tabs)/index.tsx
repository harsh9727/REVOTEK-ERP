import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Building2, KeyRound, Settings, ShieldCheck } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';

const FOUNDATION_MILESTONES = [
  'Phase 3A: Navigation, Revotek Design System, Theme, UI Kit, API Client & Secure Storage (Current)',
  'Phase 3B: Employee Authentication, Token Rotation & Session Security',
  'Phase 3C: Attendance Self-Service, Shift Info & Field GPS Check-In',
  'Phase 3D+: Field Service Tasks, AMC Visits, Notifications & Self-Service',
] as const;

export default function HomeScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();

  return (
    <ScreenContainer>
      <AppHeader
        title="Revotek Employee"
        subtitle="Mobile App Foundation"
        rightAction={<StatusBadge label="Phase 3A" tone="primary" />}
      />

      <AppCard
        title="Welcome to Revotek ERP Mobile"
        subtitle="Unified Android & iOS Workspace"
        headerRight={<Building2 size={20} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        <Text style={[theme.typography.body, { color: theme.colors.textSecondary }]}>
          The core mobile foundation, brand theme, API client, and secure credential storage abstractions are configured. Operational employee workflows will be connected progressively starting in Phase 3B.
        </Text>
      </AppCard>

      <AppCard
        title="Foundation Quick Access"
        subtitle="Preview Phase 3A navigation routes"
        style={styles.cardGap}
      >
        <View style={[styles.buttonStack, { gap: theme.spacing.sm }]}>
          <AppButton
            title="App Settings & Theme"
            variant="primary"
            fullWidth
            leftIcon={<Settings size={18} color={theme.colors.textInverse} />}
            onPress={() => router.push('/settings')}
          />
          <AppButton
            title="Sign-In Layout Preview (Phase 3B)"
            variant="outline"
            fullWidth
            leftIcon={<KeyRound size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/(auth)/login')}
          />
        </View>
      </AppCard>

      <AppCard
        title="Rollout Roadmap"
        subtitle="Backend APIs & PostgreSQL remain the single source of truth"
        headerRight={<ShieldCheck size={20} color={theme.colors.success} />}
      >
        <View style={{ gap: theme.spacing.sm }}>
          {FOUNDATION_MILESTONES.map((item) => (
            <View
              key={item}
              style={[
                styles.milestoneRow,
                {
                  backgroundColor: theme.colors.surfaceMuted,
                  borderRadius: theme.radius.md,
                  padding: theme.spacing.md,
                },
              ]}
            >
              <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                {item}
              </Text>
            </View>
          ))}
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  buttonStack: {
    marginTop: 4,
  },
  milestoneRow: {
    width: '100%',
  },
});
