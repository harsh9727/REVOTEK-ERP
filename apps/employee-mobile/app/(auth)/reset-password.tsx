import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, Lock } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useTheme } from '@/hooks/useTheme';
import { authService } from '@/services/auth/auth.service';
import {
  extractZodFieldErrors,
  resetPasswordInputSchema,
} from '@/services/auth/auth.validation';
import {
  clearPendingResetGrant,
  getPendingResetGrant,
} from '@/services/auth/password-reset-session';
import { getDisplayErrorInfo } from '@/utils/error-handler';

export default function ResetPasswordScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();

  const [grant] = useState(() => getPendingResetGrant());
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      clearPendingResetGrant();
    };
  }, []);

  const handleResetPassword = async (): Promise<void> => {
    if (submitting || !grant) {
      return;
    }

    setSubmitError(null);
    const parsed = resetPasswordInputSchema.safeParse({
      resetToken: grant.resetToken,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      const { fieldErrors: mapped, formError } = extractZodFieldErrors(parsed.error);
      setFieldErrors(mapped);
      if (mapped['resetToken']) {
        setSubmitError(formError);
      }
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await authService.resetPassword(parsed.data);
      clearPendingResetGrant();
      setCompletedMessage(res.message);
    } catch (err) {
      setSubmitError(getDisplayErrorInfo(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!grant && !completedMessage) {
    return (
      <ScreenContainer>
        <AppHeader
          title="Reset Password"
          subtitle="Session invalid"
          onBack={() => router.replace('/(auth)/forgot-password')}
        />
        <AppCard title="Verification Required">
          <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
            Your OTP reset session has expired or is missing. Request a new verification OTP to reset your password.
          </Text>
          <View style={styles.spacerTop}>
            <AppButton
              title="Restart Password Recovery"
              variant="primary"
              fullWidth
              onPress={() => router.replace('/(auth)/forgot-password')}
            />
          </View>
        </AppCard>
      </ScreenContainer>
    );
  }

  if (completedMessage) {
    return (
      <ScreenContainer>
        <AppHeader title="Password Reset" subtitle="Success" />
        <AppCard
          title="Password Updated"
          headerRight={<CheckCircle2 size={22} color={theme.colors.success} />}
        >
          <Text style={[theme.typography.body, { color: theme.colors.textPrimary }]}>
            {completedMessage} All previous sessions have been revoked. Please sign in with your new password.
          </Text>
          <View style={styles.spacerTop}>
            <AppButton
              title="Proceed to Sign In"
              variant="primary"
              fullWidth
              onPress={() => router.replace('/(auth)/login')}
            />
          </View>
        </AppCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer keyboardAvoiding>
      <AppHeader
        title="Reset Password"
        subtitle={grant?.email}
        onBack={() => router.back()}
      />

      {submitError ? (
        <View
          accessible
          accessibilityRole="alert"
          style={[
            styles.errorBanner,
            {
              backgroundColor: theme.colors.dangerBg,
              borderColor: theme.colors.danger,
              borderRadius: theme.radius.md,
              padding: theme.spacing.md,
              marginBottom: theme.spacing.base,
            },
          ]}
        >
          <AlertCircle size={18} color={theme.colors.danger} />
          <Text style={[theme.typography.bodyMedium, styles.bannerText, { color: theme.colors.danger }]}>
            {submitError}
          </Text>
        </View>
      ) : null}

      <AppCard
        title="Create New Password"
        subtitle="Minimum 8 characters with uppercase, lowercase, number, and symbol"
        headerRight={<Lock size={20} color={theme.colors.primary} />}
      >
        <View style={{ gap: theme.spacing.base }}>
          <AppInput
            label="New Password"
            value={newPassword}
            onChangeText={(text) => {
              setNewPassword(text);
              if (fieldErrors['newPassword']) {
                setFieldErrors((prev) => ({ ...prev, newPassword: '' }));
              }
            }}
            placeholder="Enter strong password"
            secureTextEntry
            errorMessage={fieldErrors['newPassword']}
            disabled={submitting}
            required
          />
          <AppInput
            label="Confirm New Password"
            value={confirmPassword}
            onChangeText={(text) => {
              setConfirmPassword(text);
              if (fieldErrors['confirmPassword']) {
                setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
              }
            }}
            placeholder="Re-enter new password"
            secureTextEntry
            errorMessage={fieldErrors['confirmPassword']}
            disabled={submitting}
            required
            returnKeyType="done"
            onSubmitEditing={() => void handleResetPassword()}
          />
          <AppButton
            title={submitting ? 'Updating Password...' : 'Reset Password'}
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={submitting}
            onPress={() => void handleResetPassword()}
          />
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  errorBanner: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerText: {
    flex: 1,
  },
  spacerTop: {
    marginTop: 16,
  },
});
