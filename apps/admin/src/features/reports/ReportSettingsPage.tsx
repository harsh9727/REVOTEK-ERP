import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  REPORT_EXPORT_FORMATS,
  type ReportExportFormat,
  type ReportSettingsConfig,
  type ReportSettingsResponse,
} from '@revotek/shared';
import { Building2, Save } from 'lucide-react';
import { ErrorState, PageHeader, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { apiGet, apiPut } from '@/lib/api/client';

export function ReportSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const settingsQuery = useQuery({
    queryKey: ['reports', 'settings'],
    queryFn: () => apiGet<ReportSettingsResponse>('/reports/settings'),
  });

  const [form, setForm] = React.useState<ReportSettingsConfig | null>(null);

  React.useEffect(() => {
    if (settingsQuery.data?.data) {
      const {
        companyName: _cn,
        companyLogoUrl: _cl,
        companyEmail: _ce,
        companyPhone: _cp,
        companyAddress: _ca,
        companyGstin: _cg,
        ...config
      } = settingsQuery.data.data;
      setForm(config);
    }
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (payload: ReportSettingsConfig) =>
      apiPut<ReportSettingsResponse>('/reports/settings', payload),
    onSuccess: () => {
      toast.success('Report settings saved');
      void queryClient.invalidateQueries({ queryKey: ['reports', 'settings'] });
    },
    onError: (err) => toast.error('Failed to save settings', err.message),
  });

  if (settingsQuery.isLoading || !form) {
    return <PageLoadingState rows={6} />;
  }

  if (settingsQuery.isError) {
    return (
      <ErrorState
        message={settingsQuery.error?.message ?? 'Failed to load report settings'}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  const branding = settingsQuery.data?.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Report Settings & Corporate Branding"
        description="Configure default PDF/Excel styling, Indian financial year, retention policies, and external delivery rules."
        actions={
          <Button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate(form)}
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
          </Button>
        }
      />

      {/* Synchronized Company Branding Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" />
            Active Corporate Header Branding (Synced from Company Settings)
          </CardTitle>
          <CardDescription>
            Embedded automatically into every branded PDF and Excel workbook export.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Company Name</p>
            <p className="font-medium">{branding?.companyName ?? 'Revotek Elevators'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">GSTIN</p>
            <p className="font-mono text-xs">{branding?.companyGstin || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Email / Phone</p>
            <p className="text-xs">
              {[branding?.companyEmail, branding?.companyPhone].filter(Boolean).join(' • ') || '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Address</p>
            <p className="text-xs">{branding?.companyAddress || '—'}</p>
          </div>
        </CardContent>
      </Card>

      {/* Export & Layout Configuration */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Export Formatting &amp; Defaults</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium">Custom Header Subtext</label>
              <Input
                placeholder="e.g. Revotek Elevators Management Information System"
                value={form.headerText ?? ''}
                onChange={(e) => setForm({ ...form, headerText: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium">Confidentiality / Footer Notice</label>
              <Input
                placeholder="e.g. Confidential — Revotek Elevators Internal Document"
                value={form.footerText ?? ''}
                onChange={(e) => setForm({ ...form, footerText: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Default Format</label>
                <Select
                  value={form.defaultExportFormat}
                  onValueChange={(v) => setForm({ ...form, defaultExportFormat: v as ReportExportFormat })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REPORT_EXPORT_FORMATS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">PDF Page Size</label>
                <Select
                  value={form.defaultPageSize}
                  onValueChange={(v) =>
                    setForm({ ...form, defaultPageSize: v as ReportSettingsConfig['defaultPageSize'] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A4">A4</SelectItem>
                    <SelectItem value="LETTER">Letter</SelectItem>
                    <SelectItem value="LEGAL">Legal</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">PDF Orientation</label>
                <Select
                  value={form.pdfOrientation}
                  onValueChange={(v) =>
                    setForm({ ...form, pdfOrientation: v as ReportSettingsConfig['pdfOrientation'] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto</SelectItem>
                    <SelectItem value="portrait">Portrait</SelectItem>
                    <SelectItem value="landscape">Landscape</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Date Format</label>
                <Select
                  value={form.dateFormat}
                  onValueChange={(v) =>
                    setForm({ ...form, dateFormat: v as ReportSettingsConfig['dateFormat'] })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DD MMM YYYY">DD MMM YYYY</SelectItem>
                    <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
                    <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Currency Symbol</label>
                <Input
                  value={form.currencySymbol}
                  onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Filename Prefix</label>
                <Input
                  value={form.fileNamePrefix}
                  onChange={(e) => setForm({ ...form, fileNamePrefix: e.target.value })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Governance, Limits &amp; Scheduling</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium">Retention Days</label>
                <Input
                  type="number"
                  value={form.retentionDays}
                  onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) || 90 })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Sync Max Rows</label>
                <Input
                  type="number"
                  value={form.syncExportMaxRows}
                  onChange={(e) =>
                    setForm({ ...form, syncExportMaxRows: Number(e.target.value) || 1500 })
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Max Export Rows</label>
                <Input
                  type="number"
                  value={form.maxExportRows}
                  onChange={(e) => setForm({ ...form, maxExportRows: Number(e.target.value) || 25000 })}
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.includeCompanyLogo}
                  onCheckedChange={(c) => setForm({ ...form, includeCompanyLogo: Boolean(c) })}
                />
                Include Company Logo in PDFs
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.includeConfidentialityLabel}
                  onCheckedChange={(c) =>
                    setForm({ ...form, includeConfidentialityLabel: Boolean(c) })
                  }
                />
                Stamp Confidentiality Footer
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.excelFreezeHeader}
                  onCheckedChange={(c) => setForm({ ...form, excelFreezeHeader: Boolean(c) })}
                />
                Freeze Header Row in Excel
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.excelAutoFilter}
                  onCheckedChange={(c) => setForm({ ...form, excelAutoFilter: Boolean(c) })}
                />
                Enable Auto-Filter in Excel
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.allowUserReportSharing}
                  onCheckedChange={(c) => setForm({ ...form, allowUserReportSharing: Boolean(c) })}
                />
                Allow User-to-User Report Sharing
              </label>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <Checkbox
                  checked={form.allowExternalScheduleEmails}
                  onCheckedChange={(c) =>
                    setForm({ ...form, allowExternalScheduleEmails: Boolean(c) })
                  }
                />
                Allow External Schedule Emails
              </label>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
