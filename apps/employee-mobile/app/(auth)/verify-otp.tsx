import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, CheckCircle2, ShieldAlert } from 'lucide-react-native';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppInput } from '@/components/ui/AppInput';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useTheme } from '@/hooks/useTheme';
import { authService } from '@/services/auth/auth.service';
import {
  extractZodFieldErrors,
  verifyResetOtpInputSchema,
} from '@/services/auth/auth.validation';
import { setPendingResetGrant } from '@/services/auth/password-reset-session';
import { getDisplayErrorInfo } from '@/utils/error-handler';

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyOtpScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    email?: string;
    expiresInMinutes?: string;
    notice?: string;
  }>();

  const email = typeof params.email === 'string' ? params.email.trim().toLowerCase() : '';
  const initialNotice =
    typeof params.notice === 'string'
      ? params.notice
      : 'If an account exists with this email, a verification OTP has been sent.';
  const expiresInMinutes =
    typeof params.expiresInMinutes === 'string' && params.expiresInMinutes.trim()
      ? params.expiresInMinutes.trim()
      : '5';

  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string>(initialNotice);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async (): Promise<void> => {
    if (verifying || !email) {
      return;
    }

    setSubmitError(null);
    const parsed = verifyResetOtpInputSchema.safeParse({ email, otp });
    if (!parsed.success) {
      const { fieldErrors } = extractZodFieldErrors(parsed.error);
      setOtpError(fieldErrors['otp'] ?? 'Enter the 6-digit verification OTP.');
      return;
    }

    setOtpError(undefined);
    setVerifying(true);
    try {
      const result = await authService.verifyResetOtp({
        email: parsed.data.email,
        otp: parsed.data.otp,
      });
      // Keep reset grant in memory only so credentials never enter navigation params.
      setPendingResetGrant(parsed.data.email, result.resetToken);
      router.replace('/(auth)/reset-password');
    } catch (err) {
      setSubmitError(getDisplayErrorInfo(err).message);
    } finally {
      setVerifying(false);
    }
  };

  const handleResend = async (): Promise<void> => {
    if (resending || cooldown > 0 || !email) {
      return;
    }
    setSubmitError(null);
    setResending(true);
    try {
      const res = await authService.resendResetOtp(email);
      setInfoMessage(res.message);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setSubmitError(getDisplayErrorInfo(err).message);
    } finally {
      setResending(false);
    }
  };

  if (!email) {
    return (
      <ScreenContainer>
        <AppHeader
          title="OTP Verification"
          subtitle="Email required"
          onBack={() => router.replace('/(auth)/forgot-password')}
        />
        <AppCard title="Missing Recovery Context">
          <Text style={[theme.typography.bodyMedium, { color: theme.colors.textSecondary }]}>
            Please start by entering your registered email address on the Forgot Password screen.
          </Text>
          <View style={styles.spacerTop}>
            <AppButton
              title="Go to Forgot Password"
              variant="primary"
              fullWidth
              onPress={() => router.replace('/(auth)/forgot-password')}
            />
          </View>
        </AppCard>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer keyboardAvoiding>
      <AppHeader
        title="Verify OTP"
        subtitle={`Code expires in ${expiresInMinutes} min`}
        onBack={() => router.back()}
      />

      <View
        style={[
          styles.banner,
          {
            backgroundColor: theme.colors.infoBg,
            borderColor: theme.colors.info,
            borderRadius: theme.radius.md,
            padding: theme.spacing.md,
            marginBottom: theme.spacing.base,
          },
        ]}
      >
        <CheckCircle2 size={18} color={theme.colors.info} />
        <Text style={[theme.typography.bodyMedium, styles.bannerText, { color: theme.colors.textPrimary }]}>
          {infoMessage} ({email})
        </Text>
      </View>

      {submitError ? (
        <View
          accessible
          accessibilityRole="alert"
          style={[
            styles.banner,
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
        title="Enter Verification Code"
        subtitle="Enter the 6-digit numeric OTP sent to your email"
        headerRight={<ShieldAlert size={20} color={theme.colors.primary} />}
      >
        <View style={{ gap: theme.spacing.base }}>
          <AppInput
            label="6-Digit OTP"
            value={otp}
            onChangeText={(text) => {
              setOtp(text.replace(/[^0-9]/g, '').slice(0, 6));
              if (otpError) setOtpError(undefined);
              if (submitError) setSubmitError(null);
            }}
            placeholder="000000"
            keyboardType="number-pad"
            maxLength={6}
            errorMessage={otpError}
            disabled={verifying}
            required
            returnKeyType="done"
            onSubmitEditing={() => void handleVerify()}
          />
          <AppButton
            title={verifying ? 'Verifying...' : 'Verify OTP'}
            variant="primary"
            fullWidth
            loading={verifying}
            disabled={verifying || resending}
            onPress={() => void handleVerify()}
          />
          <AppButton
            title={
              resending
                ? 'Resending OTP...'
                : cooldown > 0
                  ? `Resend OTP in ${cooldown}s`
                  : 'Resend OTP'
            }
            variant="outline"
            fullWidth
            loading={resending}
            disabled={resending || verifying || cooldown > 0}
            onPress={() => void handleResend()}
          />
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  banner: {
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
