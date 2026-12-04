import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  updateFinanceSettingsSchema,
  type FinanceSettingsItem,
  type UpdateFinanceSettingsInput,
} from '@revotek/shared';
import { Save } from 'lucide-react';
import { type Resolver, useForm } from 'react-hook-form';
import { CheckboxField, SelectField, TextInputField, TextareaField } from '@/components/shared/FormFields';
import { ErrorState, PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiGet, apiPatch } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { hasAnyPerm } from './finance-helpers';

export function FinanceSettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { hasPermission } = useAuth();

  const settingsQuery = useQuery({
    queryKey: ['finance', 'settings'],
    queryFn: () => apiGet<FinanceSettingsItem>('/finance/settings'),
  });

  const form = useForm<UpdateFinanceSettingsInput>({
    resolver: zodResolver(updateFinanceSettingsSchema) as unknown as Resolver<UpdateFinanceSettingsInput>,
  });

  React.useEffect(() => {
    const s = settingsQuery.data?.data;
    if (s) {
      form.reset(s);
    }
  }, [settingsQuery.data, form]);

  const saveMutation = useMutation({
    mutationFn: (payload: UpdateFinanceSettingsInput) =>
      apiPatch<FinanceSettingsItem, UpdateFinanceSettingsInput>('/finance/settings', payload),
    onSuccess: () => {
      toast.success('Finance settings saved & audited');
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => toast.error('Failed to save settings', err.message),
  });

  const canManage = hasAnyPerm(hasPermission, ['finance.settings.manage', 'expenses.approve']);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance Settings"
        description="Configure company GSTIN/PAN, financial year, currency & rounding rules, concurrency-safe document prefixes, approval thresholds, and notifications."
      />

      {settingsQuery.isError ? (
        <ErrorState
          message={settingsQuery.error?.message || 'Unable to load Finance Settings'}
          onRetry={() => void settingsQuery.refetch()}
        />
      ) : settingsQuery.isLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <form className="space-y-6" onSubmit={form.handleSubmit((d) => saveMutation.mutate(d))}>
          <Card>
            <CardHeader>
              <CardTitle>Company Financial & GST Details</CardTitle>
              <CardDescription>Used for GST place-of-supply calculations (CGST+SGST vs IGST) and Sales Invoice headers.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-3">
              <TextInputField control={form.control} name="companyLegalName" label="Company Legal Name" required />
              <TextInputField control={form.control} name="companyGstin" label="Company GSTIN (15 chars)" />
              <TextInputField control={form.control} name="companyPan" label="Company PAN" />
              <TextInputField control={form.control} name="companyStateCode" label="State Code (GST)" required />
              <TextInputField control={form.control} name="companyStateName" label="State Name" required />
              <TextInputField control={form.control} name="companyAddress" label="Registered Address" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Financial Year, Currency & Rounding Policy</CardTitle>
              <CardDescription>Server-side paise precision and rounding settings enforced across invoices and journals.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-4">
              <TextInputField control={form.control} name="financialYear" label="Active Financial Year" required />
              <TextInputField control={form.control} name="financialYearStartMonth" label="FY Start Month (1-12)" type="number" required />
              <TextInputField control={form.control} name="currencyCode" label="Currency Code" required />
              <SelectField
                control={form.control}
                name="roundingPolicy"
                label="Rounding Policy"
                options={[
                  { value: 'half_up', label: 'Half-Up (2 Decimals)' },
                  { value: 'nearest_rupee', label: 'Nearest Rupee Round-Off' },
                  { value: 'none', label: 'No Invoice Round-Off' },
                ]}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Voucher & Document Number Prefixes</CardTitle>
              <CardDescription>Protected with PostgreSQL transaction advisory locks for gap-free concurrent numbering.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-4">
              <TextInputField control={form.control} name="invoicePrefix" label="Sales Invoice Prefix" required />
              <TextInputField control={form.control} name="receiptPrefix" label="Receipt Prefix" required />
              <TextInputField control={form.control} name="paymentVoucherPrefix" label="Payment Voucher Prefix" required />
              <TextInputField control={form.control} name="journalVoucherPrefix" label="Journal Voucher Prefix" required />
              <TextInputField control={form.control} name="creditNotePrefix" label="Credit Note Prefix" required />
              <TextInputField control={form.control} name="debitNotePrefix" label="Debit Note Prefix" required />
              <TextInputField control={form.control} name="incomePrefix" label="Income Prefix" required />
              <TextInputField control={form.control} name="expensePrefix" label="Expense Prefix" required />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tax Defaults, Approval Limits & Controls</CardTitle>
              <CardDescription>Configurable limits and automated alerts — zero hardcoded approval amounts.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-4">
                <TextInputField control={form.control} name="defaultGstRatePercent" label="Default GST %" type="number" />
                <TextInputField control={form.control} name="defaultPaymentTerms" label="Default Payment Terms" />
                <TextInputField control={form.control} name="defaultCreditPeriodDays" label="Credit Period (Days)" type="number" />
                <TextInputField control={form.control} name="overdueReminderDaysBefore" label="Reminder Days Before Due" type="number" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextInputField control={form.control} name="level1ApprovalLimit" label="Level 1 Approval Limit (INR)" type="number" />
                <TextInputField control={form.control} name="level2ApprovalLimit" label="Level 2 Approval Limit (INR)" type="number" />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextareaField control={form.control} name="defaultInvoiceTerms" label="Default Invoice Terms & Conditions" />
                <TextareaField control={form.control} name="defaultReceiptNotes" label="Default Receipt Notes" />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <CheckboxField control={form.control} name="allowSelfApproval" label="Allow Creator Self-Approval" />
                <CheckboxField control={form.control} name="requireApprovalForExpenses" label="Require Approval for Expenses" />
                <CheckboxField control={form.control} name="requireApprovalForInvoices" label="Require Approval for Sales Invoices" />
                <CheckboxField control={form.control} name="requireApprovalForSupplierPayments" label="Require Approval for Supplier Payments" />
                <CheckboxField control={form.control} name="enableOverduePaymentAlerts" label="Enable Overdue Payment Alerts" />
                <CheckboxField control={form.control} name="autoPostApprovedJournals" label="Auto-Post Journals on Approval" />
              </div>

              {canManage && (
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saveMutation.isPending}>
                    <Save className="mr-1.5 h-4 w-4" />
                    {saveMutation.isPending ? 'Saving...' : 'Save Finance Settings'}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
