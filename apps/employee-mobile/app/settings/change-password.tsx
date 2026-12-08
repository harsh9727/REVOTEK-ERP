import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, KeyRound, ShieldAlert } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import { authService } from '@/services/auth/auth.service';
import {
  changePasswordInputSchema,
  extractZodFieldErrors,
} from '@/services/auth/auth.validation';

export default function ChangePasswordScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const { user, logout, resetToLogin } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const mustChangePassword = Boolean(user?.mustChangePassword);

  const handleSubmit = async (): Promise<void> => {
    if (submitting) {
      return;
    }

    setFieldErrors({});
    setFormError(null);

    if (newPassword !== confirmPassword) {
      setFieldErrors({
        confirmPassword: 'New passwords do not match.',
      });
      setFormError('New passwords do not match.');
      return;
    }

    const parsed = changePasswordInputSchema.safeParse({
      currentPassword,
      newPassword,
    });

    if (!parsed.success) {
      const mapped = extractZodFieldErrors(parsed.error);
      setFieldErrors(mapped.fieldErrors);
      setFormError(mapped.formError);
      return;
    }

    setSubmitting(true);
    try {
      await authService.changePassword(parsed.data);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await resetToLogin(
        'Password updated. Active sessions were revoked — please sign in with your new password.',
      );
    } catch (error) {
      const normalized = parseAxiosError(error);
      setFormError(normalized.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <AppHeader
        title="Change Password"
        subtitle={
          mustChangePassword
            ? 'Required before accessing workspace'
            : 'Update your account password'
        }
        rightAction={
          mustChangePassword ? undefined : (
            <AppButton
              title="Back"
              size="sm"
              variant="ghost"
              leftIcon={<ArrowLeft size={16} color={theme.colors.textPrimary} />}
              onPress={() => router.back()}
              disabled={submitting}
            />
          )
        }
      />

      {mustChangePassword ? (
        <View
          style={[
            styles.noticeBanner,
            {
              backgroundColor: theme.colors.warningBg,
              borderColor: theme.colors.warning,
              borderRadius: theme.radius.md,
              padding: theme.spacing.md,
              marginBottom: theme.spacing.base,
            },
          ]}
        >
          <ShieldAlert size={18} color={theme.colors.warning} />
          <Text
            style={[
              theme.typography.bodyMedium,
              { color: theme.colors.textPrimary, flex: 1 },
            ]}
          >
            Your administrator requires a password update before you continue.
            Changing your password signs out all active sessions.
          </Text>
        </View>
      ) : null}

      <AppCard
        title="Security Credentials"
        subtitle="Minimum 8 characters with uppercase, lowercase, number, and symbol."
        style={styles.cardGap}
      >
        <View style={{ gap: theme.spacing.md }}>
          {formError ? (
            <View
              accessibilityRole="alert"
              style={[
                styles.errorBanner,
                {
                  backgroundColor: theme.colors.dangerBg,
                  borderRadius: theme.radius.md,
                  padding: theme.spacing.md,
                },
              ]}
            >
              <Text
                style={[
                  theme.typography.caption,
                  { color: theme.colors.danger, fontWeight: '600' },
                ]}
              >
                {formError}
              </Text>
            </View>
          ) : null}

          <AppInput
            label="Current Password"
            value={currentPassword}
            onChangeText={(value) => {
              setCurrentPassword(value);
              if (fieldErrors['currentPassword']) {
                setFieldErrors((prev) => ({ ...prev, currentPassword: '' }));
              }
            }}
            placeholder="Enter current password"
            secureTextEntry
            required
            disabled={submitting}
            errorMessage={fieldErrors['currentPassword'] || undefined}
          />

          <AppInput
            label="New Password"
            value={newPassword}
            onChangeText={(value) => {
              setNewPassword(value);
              if (fieldErrors['newPassword']) {
                setFieldErrors((prev) => ({ ...prev, newPassword: '' }));
              }
            }}
            placeholder="Enter strong new password"
            secureTextEntry
            required
            disabled={submitting}
            errorMessage={fieldErrors['newPassword'] || undefined}
          />

          <AppInput
            label="Confirm New Password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              if (fieldErrors['confirmPassword']) {
                setFieldErrors((prev) => ({ ...prev, confirmPassword: '' }));
              }
            }}
            placeholder="Re-enter new password"
            secureTextEntry
            required
            disabled={submitting}
            errorMessage={fieldErrors['confirmPassword'] || undefined}
          />

          <AppButton
            title="Update Password"
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={submitting}
            leftIcon={<KeyRound size={18} color={theme.colors.textInverse} />}
            onPress={() => {
              void handleSubmit();
            }}
          />

          {mustChangePassword ? (
            <AppButton
              title="Sign Out"
              variant="outline"
              fullWidth
              disabled={submitting}
              onPress={() => {
                void logout();
              }}
            />
          ) : null}
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  noticeBanner: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  errorBanner: {
    width: '100%',
  },
});
