import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ShieldCheck } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useTheme } from '@/hooks/useTheme';

export default function LoginPreviewScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  return (
    <ScreenContainer keyboardAvoiding>
      <AppHeader
        title="Sign In"
        subtitle="Revotek Employee Account"
        onBack={() => router.back()}
        rightAction={<StatusBadge label="Phase 3B Preview" tone="warning" />}
      />

      <AppCard
        title="Employee Authentication"
        subtitle="Supports Email, Phone, or Employee Code"
        style={styles.cardGap}
      >
        <View style={{ gap: theme.spacing.base }}>
          <AppInput
            label="Employee Identifier"
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="Email, phone, or employee code"
            required
          />
          <AppInput
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            secureTextEntry
            required
          />
          <AppButton
            title="Sign In Connected in Phase 3B"
            variant="primary"
            fullWidth
            disabled
            accessibilityHint="Authentication API integration will be implemented in Phase 3B"
          />
        </View>
      </AppCard>

      <AppCard
        title="Security Architecture"
        subtitle="Ready for Phase 3B integration"
        headerRight={<ShieldCheck size={20} color={theme.colors.success} />}
      >
        <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
          Sign-in, token rotation, device session management, Forgot Password, and OTP verification screens will connect to `/api/v1/auth/*` endpoints using hardware-backed Expo SecureStore in Phase 3B.
        </Text>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
});
