import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { KeyRound, Settings, UserCircle } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';

export default function ProfileScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();

  return (
    <ScreenContainer>
      <AppHeader
        title="Profile"
        subtitle="Account & App Preferences"
        rightAction={<StatusBadge label="Not Signed In" tone="neutral" />}
      />

      <EmptyState
        icon={<UserCircle size={28} color={theme.colors.primary} />}
        title="Employee Profile Foundation"
        description="Your Revotek employee details, active device sessions, and self-service profile controls will appear here once Phase 3B authentication is connected."
        style={styles.spacer}
      />

      <AppCard
        title="Account & App Options"
        subtitle="Available in Phase 3A foundation"
      >
        <View style={{ gap: theme.spacing.sm }}>
          <AppButton
            title="App Settings & Theme"
            variant="primary"
            fullWidth
            leftIcon={<Settings size={18} color={theme.colors.textInverse} />}
            onPress={() => router.push('/settings')}
          />
          <AppButton
            title="Authentication Preview"
            variant="outline"
            fullWidth
            leftIcon={<KeyRound size={18} color={theme.colors.primary} />}
            onPress={() => router.push('/(auth)/login')}
          />
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  spacer: {
    marginBottom: 16,
  },
});
