import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordInputSchema, type ChangePasswordInput } from '@revotek/shared';
import { AlertCircle, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { type Control, Controller, useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { PageLoadingState } from '@/components/shared/StateViews';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiPost } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { AuthShell } from './AuthShell';
import { PasswordRulesChecklist } from './PasswordRulesChecklist';

const changePasswordFormSchema = changePasswordInputSchema
  .extend({ confirmPassword: z.string().min(1, 'Please confirm your new password') })
  .refine((data) => data.newPassword === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from the current one',
  });

type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;

function PasswordField({
  control,
  name,
  label,
  autoComplete,
  visible,
}: {
  control: Control<ChangePasswordFormValues>;
  name: keyof ChangePasswordFormValues;
  label: string;
  autoComplete: 'current-password' | 'new-password';
  visible: boolean;
}) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState, formState }) => (
        <div className="space-y-1.5">
          <Label htmlFor={name} className="text-xs font-semibold text-foreground">
            {label} <span className="text-destructive">*</span>
          </Label>
          <div className="relative">
            <Lock
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={name}
              type={visible ? 'text' : 'password'}
              autoComplete={autoComplete}
              disabled={formState.isSubmitting}
              aria-invalid={Boolean(fieldState.error)}
              className="h-11 pl-9"
              value={field.value}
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
  );
}

export function ChangePasswordPage() {
  const { user, isLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [showPasswords, setShowPasswords] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [isChanged, setIsChanged] = React.useState(false);

  const form = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background p-6">
        <PageLoadingState rows={6} />
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={isChanged ? { passwordReset: true } : { from: { pathname: '/change-password' } }}
      />
    );
  }

  const onSubmit = async (values: ChangePasswordFormValues) => {
    setServerError(null);
    try {
      await apiPost<unknown, ChangePasswordInput>('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to change password');
      return;
    }
    setIsChanged(true);
    // The server has already closed every session, so this only clears the local user.
    await logout().catch(() => undefined);
  };

  const isForced = user.mustChangePassword;

  return (
    <AuthShell>
      <div className="mb-6">
        <h2 className="text-xl font-bold tracking-tight text-foreground">
          {isForced ? 'Set a new password' : 'Change password'}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {isForced
            ? 'You need to replace your current password before you can use the ERP.'
            : 'You will be signed out on all devices and asked to sign in again.'}
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
        {serverError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-medium text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        ) : null}

        <PasswordField
          control={form.control}
          name="currentPassword"
          label="Current Password"
          autoComplete="current-password"
          visible={showPasswords}
        />
        <PasswordField
          control={form.control}
          name="newPassword"
          label="New Password"
          autoComplete="new-password"
          visible={showPasswords}
        />
        <PasswordRulesChecklist password={form.watch('newPassword')} />
        <PasswordField
          control={form.control}
          name="confirmPassword"
          label="Confirm New Password"
          autoComplete="new-password"
          visible={showPasswords}
        />

        <button
          type="button"
          onClick={() => setShowPasswords((prev) => !prev)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          {showPasswords ? (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {showPasswords ? 'Hide passwords' : 'Show passwords'}
        </button>

        <Button
          type="submit"
          className="h-11 w-full text-sm font-semibold shadow-sm"
          disabled={form.formState.isSubmitting}
        >
          {form.formState.isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : null}
          <span>Change Password</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full text-sm"
          disabled={form.formState.isSubmitting}
          onClick={() => (isForced ? void logout().catch(() => undefined) : navigate(-1))}
        >
          {isForced ? 'Sign out' : 'Cancel'}
        </Button>
      </form>
    </AuthShell>
  );
}
