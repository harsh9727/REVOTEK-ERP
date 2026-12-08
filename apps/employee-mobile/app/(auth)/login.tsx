import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, Building2, LogIn, ShieldCheck } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { ApiClientError } from '@/services/api/api-errors';
import { validateLoginForm } from '@/services/auth/auth.validation';
import { getDisplayErrorInfo } from '@/utils/error-handler';

export default function LoginScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const { login, status, authNotice, clearAuthFeedback } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isSubmitting = status === 'authenticating';

  const handleIdentifierChange = (text: string): void => {
    setIdentifier(text);
    if (fieldErrors['identifier']) {
      setFieldErrors((prev) => ({ ...prev, identifier: '' }));
    }
    if (submitError || authNotice) {
      setSubmitError(null);
      clearAuthFeedback();
    }
  };

  const handlePasswordChange = (text: string): void => {
    setPassword(text);
    if (fieldErrors['password']) {
      setFieldErrors((prev) => ({ ...prev, password: '' }));
    }
    if (submitError || authNotice) {
      setSubmitError(null);
      clearAuthFeedback();
    }
  };

  const handleLogin = async (): Promise<void> => {
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);
    clearAuthFeedback();

    const validation = validateLoginForm({ identifier, password });
    if (!validation.success) {
      setFieldErrors(validation.fieldErrors);
      setSubmitError(validation.formError);
      return;
    }

    setFieldErrors({});
    try {
      await login(validation.data.identifier, validation.data.password);
    } catch (err) {
      if (err instanceof ApiClientError && err.details.length > 0) {
        const nextFieldErrors: Record<string, string> = {};
        for (const detail of err.details) {
          if (detail.field && !nextFieldErrors[detail.field]) {
            nextFieldErrors[detail.field] = detail.message;
          }
        }
        setFieldErrors(nextFieldErrors);
      }
      const display = getDisplayErrorInfo(err);
      setSubmitError(display.message);
    }
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.brandHeader}>
        <View
          style={[
            styles.brandIconCircle,
            {
              backgroundColor: theme.colors.primaryLight,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.lg,
            },
          ]}
        >
          <Building2 size={28} color={theme.colors.primary} />
        </View>
        <View style={styles.brandTextBlock}>
          <Text style={[theme.typography.screenHeading, { color: theme.colors.textPrimary }]}>
            Revotek Employee
          </Text>
          <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
            Sign in with your Revotek ERP account
          </Text>
        </View>
        <StatusBadge label="ERP Portal" tone="primary" />
      </View>

      {authNotice ? (
        <View
          accessible
          accessibilityRole="alert"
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
          <AlertCircle size={18} color={theme.colors.warning} />
          <Text
            style={[
              theme.typography.bodyMedium,
              styles.bannerText,
              { color: theme.colors.textPrimary },
            ]}
          >
            {authNotice}
          </Text>
        </View>
      ) : null}

      {submitError ? (
        <View
          accessible
          accessibilityRole="alert"
          style={[
            styles.noticeBanner,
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
          <Text
            style={[
              theme.typography.bodyMedium,
              styles.bannerText,
              { color: theme.colors.danger },
            ]}
          >
            {submitError}
          </Text>
        </View>
      ) : null}

      <AppCard
        title="Employee Sign In"
        subtitle="Use your company email, mobile number, or employee ID"
        style={styles.cardGap}
      >
        <View style={{ gap: theme.spacing.base }}>
          <AppInput
            label="Employee Identifier"
            value={identifier}
            onChangeText={handleIdentifierChange}
            placeholder="Email, phone, or employee code"
            errorMessage={fieldErrors['identifier']}
            disabled={isSubmitting}
            required
            returnKeyType="next"
          />
          <AppInput
            label="Password"
            value={password}
            onChangeText={handlePasswordChange}
            placeholder="Enter password"
            errorMessage={fieldErrors['password']}
            secureTextEntry
            disabled={isSubmitting}
            required
            returnKeyType="done"
            onSubmitEditing={() => void handleLogin()}
          />
          <AppButton
            title={isSubmitting ? 'Signing In...' : 'Sign In'}
            variant="primary"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting}
            leftIcon={<LogIn size={18} color={theme.colors.textInverse} />}
            onPress={() => void handleLogin()}
            accessibilityLabel="Sign in to Revotek Employee"
          />
          <AppButton
            title="Forgot Password?"
            variant="ghost"
            fullWidth
            disabled={isSubmitting}
            onPress={() => router.push('/(auth)/forgot-password')}
            accessibilityLabel="Reset forgotten password"
          />
        </View>
      </AppCard>

      <AppCard
        title="Session & Device Security"
        subtitle="Protected by hardware-backed credential storage"
        headerRight={<ShieldCheck size={20} color={theme.colors.success} />}
      >
        <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
          Sessions use short-lived access tokens paired with single-use rotating refresh tokens stored in OS SecureStore. Passwords are never saved on the device.
        </Text>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
    marginTop: 8,
  },
  brandIconCircle: {
    width: 52,
    height: 52,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTextBlock: {
    flex: 1,
  },
  noticeBanner: {
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerText: {
    flex: 1,
  },
  cardGap: {
    marginBottom: 16,
  },
});
