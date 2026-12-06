import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminSecurityPolicySchema, type AdminSecurityPolicy } from '@revotek/shared';
import { LockKeyhole, Shield } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { CheckboxField, TextInputField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiGet, apiPut } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';

export function SecuritySettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('security.manage') || hasPermission('settings.update');

  const policyQuery = useQuery({
    queryKey: ['admin', 'security-policy'],
    queryFn: () => apiGet<AdminSecurityPolicy>('/admin/security-policy'),
  });

  const form = useForm<AdminSecurityPolicy>({
    resolver: zodResolver(adminSecurityPolicySchema) as Resolver<AdminSecurityPolicy>,
    defaultValues: {
      minPasswordLength: 8,
      requireSpecialChar: true,
      passwordExpiryDays: 90,
      maxFailedLoginAttempts: 5,
      lockoutDurationMinutes: 30,
      sessionTimeoutMinutes: 480,
      enforceMustChangePassword: true,
      otpExpiryMinutes: 10,
      sendLoginAlertEmail: false,
      mfaReadinessEnabled: true,
    },
  });

  const data = policyQuery.data?.data;
  React.useEffect(() => {
    if (data && !Array.isArray(data)) {
      form.reset(data);
    }
  }, [data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: AdminSecurityPolicy) => apiPut('/admin/security-policy', payload),
    onSuccess: () => {
      toast.success('Security policy updated', 'New authentication and session rules are active.');
      void queryClient.invalidateQueries({ queryKey: ['admin', 'security-policy'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'system-settings'] });
    },
    onError: (err) => toast.error('Update failed', err.message),
  });

  if (policyQuery.isLoading) {
    return <PageLoadingState rows={5} />;
  }

  if (policyQuery.isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Security Settings"
          description="Configure live password complexity, account lockouts, idle session timeouts, and forced credential resets."
        />
        <ErrorState message={policyQuery.error.message} onRetry={() => void policyQuery.refetch()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security Settings"
        description="Configure authentication guardrails, account lockout thresholds, idle session expiry, and OTP windows."
      />

      <form
        className="space-y-6 max-w-4xl"
        onSubmit={form.handleSubmit((values) => saveMutation.mutate(values))}
      >
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <LockKeyhole className="h-4 w-4 text-primary" aria-hidden="true" />
              Password & Credential Policy
            </CardTitle>
            <CardDescription>
              Enforced on password changes, resets, and user onboarding.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField
                control={form.control}
                name="minPasswordLength"
                label="Min Password Length"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="passwordExpiryDays"
                label="Password Expiry (days, 0=never)"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="otpExpiryMinutes"
                label="Reset OTP Window (mins)"
                type="number"
                required
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-2">
              <CheckboxField
                control={form.control}
                name="requireSpecialChar"
                label="Require at least one special character in passwords"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="enforceMustChangePassword"
                label="Block ERP API access until initial/reset password change is completed"
                disabled={!canEdit}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Shield className="h-4 w-4 text-primary" aria-hidden="true" />
              Brute-Force Lockout & Session Security
            </CardTitle>
            <CardDescription>
              Automatic protection against repeated invalid login attempts and stale sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextInputField
                control={form.control}
                name="maxFailedLoginAttempts"
                label="Max Failed Logins Before Lock"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="lockoutDurationMinutes"
                label="Lockout Duration (mins)"
                type="number"
                required
                disabled={!canEdit}
              />
              <TextInputField
                control={form.control}
                name="sessionTimeoutMinutes"
                label="Idle Session Timeout (mins)"
                type="number"
                required
                disabled={!canEdit}
              />
            </div>

            <div className="space-y-2">
              <CheckboxField
                control={form.control}
                name="sendLoginAlertEmail"
                label="Send security alert email notification on suspicious lockouts"
                disabled={!canEdit}
              />
              <CheckboxField
                control={form.control}
                name="mfaReadinessEnabled"
                label="Enable MFA enforcement readiness telemetry"
                disabled={!canEdit}
              />
            </div>

            {canEdit ? (
              <div className="pt-2">
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? 'Saving...' : 'Save Security Policy'}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
