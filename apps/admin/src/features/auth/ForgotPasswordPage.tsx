import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  forgotPasswordInputSchema,
  strongPasswordSchema,
  type ForgotPasswordInput,
  type ForgotPasswordResponse,
  type ResetPasswordInput,
  type ResetPasswordResponse,
  type VerifyResetOtpInput,
  type VerifyResetOtpResponse,
} from '@revotek/shared';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Controller, useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { cn } from '@/lib/utils';
import { AuthShell } from './AuthShell';
import { PasswordRulesChecklist } from './PasswordRulesChecklist';

type ResetStep = 'email' | 'otp' | 'reset' | 'success';

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

const resetPasswordFormSchema = z
  .object({
    newPassword: strongPasswordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;

const PROGRESS_STEPS: Array<{ id: Exclude<ResetStep, 'success'>; label: string }> = [
  { id: 'email', label: 'Email' },
  { id: 'otp', label: 'Verify OTP' },
  { id: 'reset', label: 'New Password' },
];

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ForgotPasswordPage() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = React.useState<ResetStep>('email');
  const [targetEmail, setTargetEmail] = React.useState('');
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const [otpDigits, setOtpDigits] = React.useState<string[]>(() => Array(OTP_LENGTH).fill(''));
  const [otpError, setOtpError] = React.useState<string | null>(null);
  const [otpSecondsLeft, setOtpSecondsLeft] = React.useState(0);
  const [resendSecondsLeft, setResendSecondsLeft] = React.useState(0);
  const [isVerifyingOtp, setIsVerifyingOtp] = React.useState(false);
  const [isResending, setIsResending] = React.useState(false);

  const [resetToken, setResetToken] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);

  const otpInputRefs = React.useRef<Array<HTMLInputElement | null>>([]);
  const submitLockRef = React.useRef(false);

  const emailForm = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordInputSchema),
    defaultValues: { email: '' },
  });

  const passwordForm = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      newPassword: '',
      confirmPassword: '',
    },
  });

  const clearSensitiveState = React.useCallback(() => {
    setOtpDigits(Array(OTP_LENGTH).fill(''));
    setResetToken('');
    setOtpError(null);
    setServerError(null);
    passwordForm.reset({ newPassword: '', confirmPassword: '' });
  }, [passwordForm]);

  React.useEffect(() => {
    return () => {
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setResetToken('');
    };
  }, []);

  React.useEffect(() => {
    if (step !== 'otp' || (otpSecondsLeft <= 0 && resendSecondsLeft <= 0)) return;
    const timer = window.setInterval(() => {
      setOtpSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
      setResendSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, otpSecondsLeft, resendSecondsLeft]);

  React.useEffect(() => {
    if (step === 'otp') {
      otpInputRefs.current[0]?.focus();
    }
  }, [step]);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const applyOtpDispatchState = (email: string, data: ForgotPasswordResponse) => {
    const expiryMinutes = data.expiresInMinutes ?? 5;
    setTargetEmail(email);
    setInfoMessage(data.message);
    setOtpDigits(Array(OTP_LENGTH).fill(''));
    setOtpError(null);
    setResetToken('');
    setOtpSecondsLeft(expiryMinutes * 60);
    setResendSecondsLeft(RESEND_COOLDOWN_SECONDS);
  };

  const onEmailSubmit = async (values: ForgotPasswordInput) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setServerError(null);
    try {
      const response = await apiPost<ForgotPasswordResponse, ForgotPasswordInput>(
        '/auth/forgot-password',
        values,
      );
      applyOtpDispatchState(values.email, response.data);
      setStep('otp');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to send verification OTP');
    } finally {
      submitLockRef.current = false;
    }
  };

  const onResendOtp = async () => {
    if (!targetEmail || resendSecondsLeft > 0 || isResending || submitLockRef.current) return;
    submitLockRef.current = true;
    setServerError(null);
    setOtpError(null);
    setIsResending(true);
    try {
      const response = await apiPost<ForgotPasswordResponse, ForgotPasswordInput>(
        '/auth/resend-reset-otp',
        { email: targetEmail },
      );
      applyOtpDispatchState(targetEmail, response.data);
      toast.info('OTP Resent', 'If an account exists, a fresh verification OTP has been sent.');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to resend verification OTP');
    } finally {
      setIsResending(false);
      submitLockRef.current = false;
    }
  };

  const handleOtpChange = (index: number, rawValue: string) => {
    const cleaned = rawValue.replace(/\D/g, '');
    setOtpError(null);
    setServerError(null);

    if (!cleaned) {
      setOtpDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, OTP_LENGTH).split('');
      setOtpDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < OTP_LENGTH; i += 1) {
          const ch = i >= index ? pasted[i - index] : undefined;
          if (ch !== undefined) {
            next[i] = ch;
          }
        }
        return next;
      });
      const focusIdx = Math.min(index + pasted.length, OTP_LENGTH - 1);
      otpInputRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });

    if (index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowLeft' && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (event.key === 'ArrowRight' && index < OTP_LENGTH - 1) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LENGTH);
    if (!pasted) return;
    event.preventDefault();
    setOtpError(null);
    setServerError(null);

    const next: string[] = Array.from({ length: OTP_LENGTH }, (_, i) => pasted.charAt(i));
    setOtpDigits(next);
    const focusIdx = Math.min(pasted.length, OTP_LENGTH - 1);
    otpInputRefs.current[focusIdx]?.focus();
  };

  const onVerifyOtpSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isVerifyingOtp || submitLockRef.current) return;
    setServerError(null);

    if (otpSecondsLeft <= 0) {
      setOtpError('Verification OTP has expired. Please resend a new OTP.');
      return;
    }

    const otp = otpDigits.join('');
    if (!/^\d{6}$/.test(otp)) {
      setOtpError('Please enter the 6-digit verification OTP.');
      return;
    }

    submitLockRef.current = true;
    setIsVerifyingOtp(true);
    try {
      const response = await apiPost<VerifyResetOtpResponse, VerifyResetOtpInput>(
        '/auth/verify-reset-otp',
        { email: targetEmail, otp },
      );
      setResetToken(response.data.resetToken);
      setOtpDigits(Array(OTP_LENGTH).fill(''));
      setInfoMessage(null);
      setStep('reset');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Invalid or expired verification OTP.');
    } finally {
      setIsVerifyingOtp(false);
      submitLockRef.current = false;
    }
  };

  const onResetPasswordSubmit = async (values: ResetPasswordFormValues) => {
    if (submitLockRef.current || !resetToken) return;
    submitLockRef.current = true;
    setServerError(null);
    try {
      await apiPost<ResetPasswordResponse, ResetPasswordInput>('/auth/reset-password', {
        resetToken,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      clearSensitiveState();
      setStep('success');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      submitLockRef.current = false;
    }
  };

  const watchedPassword = passwordForm.watch('newPassword') ?? '';
  const currentProgressIndex =
    step === 'success' ? PROGRESS_STEPS.length : PROGRESS_STEPS.findIndex((s) => s.id === step);

  if (step === 'success') {
    return (
      <AuthShell>
        <div className="py-2 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-foreground">
            Password Reset Successful!
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Your password has been updated successfully.
          </p>
          <Button
            type="button"
            className="mt-6 h-11 w-full text-sm font-semibold shadow-sm"
            onClick={() => {
              clearSensitiveState();
              navigate('/login', { replace: true });
            }}
          >
            Back to Login
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="mb-5">
        <Link
          to="/login"
          onClick={clearSensitiveState}
          className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Login
        </Link>

        <ol aria-label="Password reset progress" className="mb-5 grid grid-cols-3 gap-2">
          {PROGRESS_STEPS.map((item, idx) => {
            const isCompleted = idx < currentProgressIndex;
            const isActive = idx === currentProgressIndex;
            return (
              <li key={item.id} className="space-y-1.5">
                <div
                  className={cn(
                    'h-1.5 w-full rounded-full transition-colors',
                    isCompleted || isActive ? 'bg-primary' : 'bg-border',
                  )}
                />
                <p
                  className={cn(
                    'text-[11px] font-medium',
                    isActive
                      ? 'text-primary'
                      : isCompleted
                        ? 'text-foreground'
                        : 'text-muted-foreground',
                  )}
                >
                  {idx + 1}. {item.label}
                </p>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {step === 'reset' ? (
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            ) : (
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              {step === 'email'
                ? 'Forgot Password?'
                : step === 'otp'
                  ? 'Verify Your Email'
                  : 'Set New Password'}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {step === 'email'
                ? 'Enter your registered email address. We will send you a verification OTP.'
                : step === 'otp'
                  ? 'Enter the 6-digit OTP sent to your registered email.'
                  : `Create a strong password for ${targetEmail}`}
            </p>
          </div>
        </div>
      </div>

      {serverError ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      ) : null}

      {step === 'email' ? (
        <form onSubmit={emailForm.handleSubmit(onEmailSubmit)} className="space-y-4" noValidate>
          <Controller
            control={emailForm.control}
            name="email"
            render={({ field, fieldState }) => (
              <div className="space-y-1.5">
                <Label htmlFor="reset-email" className="text-xs font-semibold text-foreground">
                  Registered Email <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@revotek.in"
                    disabled={emailForm.formState.isSubmitting}
                    aria-invalid={Boolean(fieldState.error)}
                    className="h-11 pl-9"
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                </div>
                {fieldState.error ? (
                  <p className="text-xs text-destructive">{fieldState.error.message}</p>
                ) : null}
              </div>
            )}
          />

          <Button
            type="submit"
            className="h-11 w-full text-sm font-semibold shadow-sm"
            disabled={emailForm.formState.isSubmitting}
          >
            {emailForm.formState.isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            <span>Send OTP</span>
            {!emailForm.formState.isSubmitting ? (
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            ) : null}
          </Button>
        </form>
      ) : null}

      {step === 'otp' ? (
        <form onSubmit={onVerifyOtpSubmit} className="space-y-4" noValidate>
          {infoMessage ? (
            <div
              role="status"
              className="rounded-lg border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs text-sky-900"
            >
              <p className="font-medium">{infoMessage}</p>
              <p className="mt-0.5 text-sky-800/80">
                Email: <span className="font-semibold">{targetEmail}</span>
              </p>
            </div>
          ) : null}

          <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {otpSecondsLeft > 0 ? 'OTP expires in' : 'OTP expired'}
            </span>
            <span
              className={cn(
                'font-mono font-semibold',
                otpSecondsLeft > 60
                  ? 'text-foreground'
                  : otpSecondsLeft > 0
                    ? 'text-amber-600'
                    : 'text-destructive',
              )}
            >
              {formatCountdown(otpSecondsLeft)}
            </span>
          </div>

          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">
              6-Digit OTP <span className="text-destructive">*</span>
            </Label>

            <div
              role="group"
              aria-label="6-digit verification OTP"
              className="grid grid-cols-6 gap-2"
            >
              {otpDigits.map((digit, index) => (
                <input
                  key={index}
                  ref={(el) => {
                    otpInputRefs.current[index] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={index === 0 ? 'one-time-code' : 'off'}
                  maxLength={OTP_LENGTH}
                  aria-label={`Verification OTP digit ${index + 1}`}
                  value={digit}
                  disabled={isVerifyingOtp}
                  onChange={(e) => handleOtpChange(index, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(index, e)}
                  onPaste={handleOtpPaste}
                  className={cn(
                    'h-12 w-full rounded-lg border bg-card text-center font-mono text-lg font-bold text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50',
                    otpError ? 'border-destructive' : 'border-input',
                  )}
                />
              ))}
            </div>

            {otpError ? <p className="text-xs text-destructive">{otpError}</p> : null}
          </div>

          <Button
            type="submit"
            className="h-11 w-full text-sm font-semibold shadow-sm"
            disabled={isVerifyingOtp || otpSecondsLeft <= 0}
          >
            {isVerifyingOtp ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            <span>Verify OTP</span>
            {!isVerifyingOtp ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
          </Button>

          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                clearSensitiveState();
                setInfoMessage(null);
                setStep('email');
              }}
              className="font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Change Email
            </button>

            <button
              type="button"
              disabled={resendSecondsLeft > 0 || isResending}
              onClick={onResendOtp}
              className="inline-flex items-center gap-1.5 font-medium text-primary transition-colors hover:text-primary/80 disabled:cursor-not-allowed disabled:text-muted-foreground"
            >
              <RefreshCw
                className={cn('h-3.5 w-3.5', isResending && 'animate-spin')}
                aria-hidden="true"
              />
              {resendSecondsLeft > 0 ? `Resend OTP in ${resendSecondsLeft}s` : 'Resend OTP'}
            </button>
          </div>
        </form>
      ) : null}

      {step === 'reset' ? (
        <form
          onSubmit={passwordForm.handleSubmit(onResetPasswordSubmit)}
          className="space-y-4"
          noValidate
        >
          <Controller
            control={passwordForm.control}
            name="newPassword"
            render={({ field, fieldState }) => (
              <div className="space-y-1.5">
                <Label htmlFor="newPassword" className="text-xs font-semibold text-foreground">
                  New Password <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="newPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Enter a strong password"
                    disabled={passwordForm.formState.isSubmitting}
                    aria-invalid={Boolean(fieldState.error)}
                    className="h-11 pl-9 pr-10"
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldState.error ? (
                  <p className="text-xs text-destructive">{fieldState.error.message}</p>
                ) : null}
              </div>
            )}
          />

          <PasswordRulesChecklist password={watchedPassword} />

          <Controller
            control={passwordForm.control}
            name="confirmPassword"
            render={({ field, fieldState }) => (
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword" className="text-xs font-semibold text-foreground">
                  Confirm New Password <span className="text-destructive">*</span>
                </Label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="confirmPassword"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter your new password"
                    disabled={passwordForm.formState.isSubmitting}
                    aria-invalid={Boolean(fieldState.error)}
                    className="h-11 pl-9 pr-10"
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {fieldState.error ? (
                  <p className="text-xs text-destructive">{fieldState.error.message}</p>
                ) : null}
              </div>
            )}
          />

          <Button
            type="submit"
            className="h-11 w-full text-sm font-semibold shadow-sm"
            disabled={passwordForm.formState.isSubmitting}
          >
            {passwordForm.formState.isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : null}
            <span>Update Password</span>
          </Button>
        </form>
      ) : null}
    </AuthShell>
  );
}
