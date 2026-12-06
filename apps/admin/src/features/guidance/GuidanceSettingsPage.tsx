import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { GuidanceSettingsConfig } from '@revotek/shared';
import { Save, Settings2 } from 'lucide-react';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { guidanceApi } from './guidance.api';

export function GuidanceSettingsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const settingsQuery = useQuery({
    queryKey: ['guidance', 'settings'],
    queryFn: guidanceApi.getSettings,
  });

  const [form, setForm] = React.useState<GuidanceSettingsConfig>({
    defaultLanguage: 'bilingual',
    enableFeedback: true,
    enableViewTracking: true,
    showVerificationBadges: true,
    showTechnicalReferencesToAll: false,
    requireReviewBeforePublish: true,
    recentDaysWindow: 30,
  });

  React.useEffect(() => {
    if (settingsQuery.data) {
      setForm(settingsQuery.data);
    }
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (payload: GuidanceSettingsConfig) => guidanceApi.updateSettings(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'settings'] });
      toast({ title: 'Guidance Center settings saved cleanly' });
    },
    onError: (err) => {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save settings',
        variant: 'error',
      });
    },
  });

  if (settingsQuery.isLoading) return <PageLoadingState rows={4} />;
  if (settingsQuery.isError) {
    return (
      <ErrorState
        message="Unable to load Guidance settings."
        onRetry={() => settingsQuery.refetch()}
      />
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Guidance Center Settings"
        description="Configure language defaults, review governance, analytics tracking, and code-reference visibility."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 className="h-4 w-4 text-primary" /> Display & Governance Preferences
          </CardTitle>
          <CardDescription>Stored centrally inside PostgreSQL `system_settings` (`guidance_settings`).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Default Language Mode</Label>
              <Select
                value={form.defaultLanguage}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, defaultLanguage: v as GuidanceSettingsConfig['defaultLanguage'] }))
                }
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="bilingual">Bilingual (English + ગુજરાતી)</SelectItem>
                  <SelectItem value="en">English Primarily</SelectItem>
                  <SelectItem value="gu">Gujarati Highlighted</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Recently Updated Window (Days)</Label>
              <Input
                type="number"
                min={7}
                max={180}
                value={form.recentDaysWindow}
                onChange={(e) =>
                  setForm((f) => ({ ...f, recentDaysWindow: Number(e.target.value) || 30 }))
                }
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border p-4">
            {(
              [
                [
                  'enableFeedback',
                  'Allow users to submit Helpful / Not Helpful feedback & improvement notes',
                ],
                [
                  'enableViewTracking',
                  'Track deduplicated article read counts to rank Popular Guides',
                ],
                [
                  'showVerificationBadges',
                  'Show implementation verification badges (Verified / Partially Implemented)',
                ],
                [
                  'showTechnicalReferencesToAll',
                  'Show verified source code file paths to all users (otherwise visible to Guidance Managers only)',
                ],
                [
                  'requireReviewBeforePublish',
                  'Require Guidance Publisher approval before draft changes go live',
                ],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-3 text-sm">
                <Checkbox
                  checked={Boolean(form[key])}
                  onCheckedChange={(checked) =>
                    setForm((prev) => ({ ...prev, [key]: Boolean(checked) }))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <Button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
            <Save className="mr-1.5 h-4 w-4" /> Save Preferences
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
