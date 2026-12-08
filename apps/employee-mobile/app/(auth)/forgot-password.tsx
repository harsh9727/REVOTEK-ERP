import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AlertCircle, Mail } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useTheme } from '@/hooks/useTheme';
import { authService } from '@/services/auth/auth.service';
import {
  extractZodFieldErrors,
  forgotPasswordInputSchema,
} from '@/services/auth/auth.validation';
import { getDisplayErrorInfo } from '@/utils/error-handler';

export default function ForgotPasswordScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRequestOtp = async (): Promise<void> => {
    if (submitting) {
      return;
    }

    setSubmitError(null);
    const parsed = forgotPasswordInputSchema.safeParse({ email });
    if (!parsed.success) {
      const { fieldErrors } = extractZodFieldErrors(parsed.error);
      setEmailError(fieldErrors['email'] ?? 'Enter a valid registered email address.');
      return;
    }

    setEmailError(undefined);
    setSubmitting(true);
    try {
      const res = await authService.forgotPassword(parsed.data.email);
      router.push({
        pathname: '/(auth)/verify-otp',
        params: {
          email: parsed.data.email,
          expiresInMinutes: String(res.expiresInMinutes),
          notice: res.message,
        },
      });
    } catch (err) {
      setSubmitError(getDisplayErrorInfo(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <AppHeader
        title="Forgot Password"
        subtitle="Request email verification OTP"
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
        title="Verify Your Email"
        subtitle="Password recovery OTPs are delivered to your registered company email"
        headerRight={<Mail size={20} color={theme.colors.primary} />}
      >
        <View style={{ gap: theme.spacing.base }}>
          <AppInput
            label="Registered Email"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (emailError) setEmailError(undefined);
              if (submitError) setSubmitError(null);
            }}
            placeholder="name@revotek.in"
            keyboardType="email-address"
            errorMessage={emailError}
            disabled={submitting}
            required
            returnKeyType="done"
            onSubmitEditing={() => void handleRequestOtp()}
          />
          <AppButton
            title={submitting ? 'Sending OTP...' : 'Send Verification OTP'}
            variant="primary"
            fullWidth
            loading={submitting}
            disabled={submitting}
            onPress={() => void handleRequestOtp()}
            accessibilityLabel="Send password reset OTP"
          />
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            If an active account exists with this email, you will receive a 6-digit verification code.
          </Text>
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
});
