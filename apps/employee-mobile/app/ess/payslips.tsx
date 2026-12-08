import React, { useCallback, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, HelpCircle, Wallet } from 'lucide-react-native';
import type { PayslipItem } from '@revotek/shared';
import { AppButton } from '@/components/ui/AppButton';
import { AppCard } from '@/components/ui/AppCard';
import { AppHeader } from '@/components/ui/AppHeader';
import { AppLoader } from '@/components/ui/AppLoader';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { parseAxiosError } from '@/services/api/api-errors';
import { essQueryKeys, essService } from '@/services/ess/ess.service';
import { formatCurrencyInr, getStatusTone } from '@/services/ess/ess.utils';

export default function PayslipsScreen(): React.JSX.Element {
  const { theme } = useTheme();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasAnyPermission } = useAuth();

  const canViewPayslips = hasAnyPermission(['payslips.read', 'payroll.read']);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipItem | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadMessage, setDownloadMessage] = useState<string | null>(null);

  const structureQuery = useQuery({
    queryKey: essQueryKeys.salaryStructure,
    queryFn: () => essService.getMySalaryStructure(),
    staleTime: 60_000,
  });

  const payslipsQuery = useQuery({
    queryKey: essQueryKeys.payslips,
    queryFn: () => essService.getMyPayslips(),
    enabled: canViewPayslips,
    staleTime: 60_000,
  });

  const advancesQuery = useQuery({
    queryKey: essQueryKeys.advances,
    queryFn: () => essService.getMyAdvances(),
    staleTime: 60_000,
  });

  const loansQuery = useQuery({
    queryKey: essQueryKeys.loans,
    queryFn: () => essService.getMyLoans(),
    staleTime: 60_000,
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: essQueryKeys.salaryStructure }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.payslips }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.advances }),
        queryClient.invalidateQueries({ queryKey: essQueryKeys.loans }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [queryClient]);

  const handleDownloadPdf = async (payslip: PayslipItem) => {
    if (downloadingId) return;
    setDownloadingId(payslip.id);
    setDownloadMessage(null);
    try {
      await essService.downloadPayslipPdf(payslip.id, payslip.payslipNumber);
      setDownloadMessage(`Payslip ${payslip.payslipNumber} ready.`);
    } catch (err) {
      setDownloadMessage(err instanceof Error ? err.message : parseAxiosError(err).message);
    } finally {
      setDownloadingId(null);
    }
  };

  if (structureQuery.isLoading && !structureQuery.data) {
    return (
      <ScreenContainer scrollable={false}>
        <AppLoader fullScreen message="Loading salary & payslip information..." />
      </ScreenContainer>
    );
  }

  if (structureQuery.isError && !structureQuery.data) {
    const err = parseAxiosError(structureQuery.error);
    return (
      <ScreenContainer>
        <AppHeader
          title="Salary & Payslips"
          subtitle="Employee Compensation"
          rightAction={
            <AppButton
              title="Back"
              size="sm"
              variant="ghost"
              leftIcon={<ArrowLeft size={16} color={theme.colors.textPrimary} />}
              onPress={() => router.back()}
            />
          }
        />
        <ErrorState
          title="Unable to Load Salary Information"
          description={err.message}
          requestId={err.requestId}
          onRetry={() => {
            void onRefresh();
          }}
        />
      </ScreenContainer>
    );
  }

  const structure = structureQuery.data;
  const payslips = payslipsQuery.data ?? [];
  const advances = advancesQuery.data ?? [];
  const loans = loansQuery.data ?? [];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            void onRefresh();
          }}
          tintColor={theme.colors.primary}
        />
      }
    >
      <AppHeader
        title="Salary & Payslips"
        subtitle="Confidential employee-only view"
        rightAction={
          <AppButton
            title="Back"
            size="sm"
            variant="ghost"
            leftIcon={<ArrowLeft size={16} color={theme.colors.textPrimary} />}
            onPress={() => router.back()}
          />
        }
      />

      {downloadMessage ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: theme.colors.infoBg,
              borderRadius: theme.radius.md,
              padding: 12,
              marginBottom: 16,
            },
          ]}
        >
          <Text style={[theme.typography.caption, { color: theme.colors.info }]}>
            {downloadMessage}
          </Text>
        </View>
      ) : null}

      {/* Salary Structure Card */}
      <AppCard
        title="Active Salary Structure"
        subtitle="Read-only HR compensation profile"
        headerRight={<Wallet size={18} color={theme.colors.primary} />}
        style={styles.cardGap}
      >
        {structure ? (
          <View style={{ gap: theme.spacing.sm }}>
            <RowItem label="Effective From" value={structure.effectiveFrom} />
            <RowItem label="Basic Pay" value={formatCurrencyInr(structure.basicPay)} />
            <RowItem label="HRA" value={formatCurrencyInr(structure.hra)} />
            <RowItem label="Allowances" value={formatCurrencyInr(structure.allowances)} />
            <RowItem label="PF Deduction" value={formatCurrencyInr(structure.pfDeduction)} />
            <RowItem label="ESI Deduction" value={formatCurrencyInr(structure.esiDeduction)} />
            <RowItem
              label="Professional Tax"
              value={formatCurrencyInr(structure.professionalTax)}
            />
            <RowItem
              label="Est. Monthly Net"
              value={formatCurrencyInr(structure.netMonthlyEstimate)}
              highlight
            />
            {structure.bankAccountNumber ? (
              <RowItem
                label="Bank Account"
                value={`${structure.bankName ?? 'Bank'} (${structure.bankAccountNumber})`}
              />
            ) : null}
          </View>
        ) : (
          <Text style={[theme.typography.caption, { color: theme.colors.textSecondary }]}>
            No active salary structure assigned yet.
          </Text>
        )}
      </AppCard>

      {/* Monthly Payslips */}
      <AppCard
        title="Monthly Payslips"
        subtitle={
          canViewPayslips
            ? `${payslips.length} finalized payslip(s)`
            : 'Role permission payslips.read required'
        }
        style={styles.cardGap}
      >
        {!canViewPayslips ? (
          <EmptyState
            title="Payslip Permission Required"
            description="Your current role does not grant payslips.read permission to view monthly payslips."
          />
        ) : payslipsQuery.isLoading && payslips.length === 0 ? (
          <AppLoader message="Loading payslips..." />
        ) : payslipsQuery.isError ? (
          <ErrorState
            title="Unable to Load Payslips"
            description={parseAxiosError(payslipsQuery.error).message}
            onRetry={() => {
              void payslipsQuery.refetch();
            }}
          />
        ) : payslips.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            {payslips.map((slip) => (
              <Pressable
                key={slip.id}
                onPress={() => setSelectedPayslip(slip)}
                style={[
                  styles.slipCard,
                  {
                    backgroundColor: theme.colors.surfaceMuted,
                    borderRadius: theme.radius.md,
                    padding: theme.spacing.md,
                  },
                ]}
              >
                <View style={styles.slipHeader}>
                  <View style={styles.flexCopy}>
                    <Text
                      style={[
                        theme.typography.bodyMedium,
                        { color: theme.colors.textPrimary, fontWeight: '600' },
                      ]}
                    >
                      {slip.payrollMonth}
                    </Text>
                    <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                      {slip.payslipNumber} • Net {formatCurrencyInr(slip.netPay)}
                    </Text>
                  </View>
                  <StatusBadge label={slip.runStatus} tone={getStatusTone(slip.runStatus)} />
                </View>

                <View style={styles.slipActions}>
                  <AppButton
                    title="View Breakdown"
                    size="sm"
                    variant="outline"
                    style={styles.flexHalf}
                    onPress={() => setSelectedPayslip(slip)}
                  />
                  <AppButton
                    title="PDF"
                    size="sm"
                    variant="primary"
                    style={styles.flexHalf}
                    loading={downloadingId === slip.id}
                    leftIcon={<Download size={14} color={theme.colors.textInverse} />}
                    onPress={() => {
                      void handleDownloadPdf(slip);
                    }}
                  />
                </View>
              </Pressable>
            ))}
          </View>
        ) : (
          <EmptyState
            title="No Finalized Payslips"
            description="Published monthly payslips will appear here once payroll runs are finalized."
          />
        )}
      </AppCard>

      {/* Advances & Loans Summary */}
      {advances.length > 0 || loans.length > 0 ? (
        <AppCard
          title="Salary Advances & Loans"
          subtitle="Active deductions & balances"
          style={styles.cardGap}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {advances.map((adv) => (
              <View
                key={adv.id}
                style={[
                  styles.listRow,
                  { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    Advance {adv.advanceNumber}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    Amount: {formatCurrencyInr(adv.amount)} • Recovered:{' '}
                    {formatCurrencyInr(adv.recoveredAmount)}
                  </Text>
                </View>
                <StatusBadge label={adv.status} tone={getStatusTone(adv.status)} />
              </View>
            ))}
            {loans.map((loan) => (
              <View
                key={loan.id}
                style={[
                  styles.listRow,
                  { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, padding: 12 },
                ]}
              >
                <View style={styles.flexCopy}>
                  <Text style={[theme.typography.bodyMedium, { color: theme.colors.textPrimary }]}>
                    Loan {loan.loanNumber}
                  </Text>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>
                    EMI: {formatCurrencyInr(loan.monthlyEmi)} • Remaining:{' '}
                    {formatCurrencyInr(loan.remainingBalance)}
                  </Text>
                </View>
                <StatusBadge label={loan.status} tone={getStatusTone(loan.status)} />
              </View>
            ))}
          </View>
        </AppCard>
      ) : null}

      {/* Salary Query Shortcut */}
      <AppCard
        title="Payroll Assistance"
        subtitle="Have a question about salary or deductions?"
      >
        <AppButton
          title="Submit Salary / Payroll Query"
          variant="outline"
          fullWidth
          leftIcon={<HelpCircle size={17} color={theme.colors.primary} />}
          onPress={() =>
            router.push({ pathname: '/ess/requests', params: { category: 'salary_query' } })
          }
        />
      </AppCard>

      {/* Payslip Detail Modal */}
      <Modal
        visible={Boolean(selectedPayslip)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedPayslip(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false}>
              {selectedPayslip ? (
                <View style={{ gap: theme.spacing.sm }}>
                  <View style={styles.slipHeader}>
                    <Text style={[theme.typography.sectionHeading, { color: theme.colors.textPrimary }]}>
                      {selectedPayslip.payrollMonth}
                    </Text>
                    <StatusBadge
                      label={selectedPayslip.runStatus}
                      tone={getStatusTone(selectedPayslip.runStatus)}
                    />
                  </View>
                  <Text style={[theme.typography.caption, { color: theme.colors.textMuted, marginBottom: 8 }]}>
                    Payslip #{selectedPayslip.payslipNumber} • Payable Days:{' '}
                    {selectedPayslip.payableDays} / {selectedPayslip.calendarDays}
                  </Text>

                  <Text style={[theme.typography.label, { color: theme.colors.primary }]}>
                    Earnings Breakdown
                  </Text>
                  <RowItem
                    label="Basic Pay"
                    value={formatCurrencyInr(
                      Number(selectedPayslip.calculationBreakdown?.['basicPay'] ?? 0),
                    )}
                  />
                  <RowItem
                    label="HRA"
                    value={formatCurrencyInr(
                      Number(selectedPayslip.calculationBreakdown?.['hra'] ?? 0),
                    )}
                  />
                  <RowItem
                    label="Allowances"
                    value={formatCurrencyInr(
                      Number(selectedPayslip.calculationBreakdown?.['allowances'] ?? 0),
                    )}
                  />
                  <RowItem
                    label="Overtime Pay"
                    value={formatCurrencyInr(selectedPayslip.overtimePay)}
                  />
                  <RowItem
                    label="Gross Pay"
                    value={formatCurrencyInr(selectedPayslip.grossPay)}
                    highlight
                  />

                  <Text
                    style={[theme.typography.label, { color: theme.colors.danger, marginTop: 8 }]}
                  >
                    Deductions Breakdown
                  </Text>
                  <RowItem
                    label="Attendance Deduction"
                    value={formatCurrencyInr(selectedPayslip.attendanceDeduction)}
                  />
                  <RowItem
                    label="Statutory (PF / ESI / PT)"
                    value={formatCurrencyInr(selectedPayslip.statutoryDeductions)}
                  />
                  <RowItem
                    label="TDS Deduction"
                    value={formatCurrencyInr(selectedPayslip.tdsDeduction)}
                  />
                  <RowItem
                    label="Advance / Loan EMI"
                    value={formatCurrencyInr(
                      Number(selectedPayslip.advanceDeduction) +
                        Number(selectedPayslip.loanEmiDeduction),
                    )}
                  />
                  <RowItem
                    label="Net Salary"
                    value={formatCurrencyInr(selectedPayslip.netPay)}
                    highlight
                  />

                  <View style={styles.modalActions}>
                    <AppButton
                      title="Download PDF"
                      variant="primary"
                      style={styles.flexHalf}
                      loading={downloadingId === selectedPayslip.id}
                      leftIcon={<Download size={15} color={theme.colors.textInverse} />}
                      onPress={() => {
                        void handleDownloadPdf(selectedPayslip);
                      }}
                    />
                    <AppButton
                      title="Close"
                      variant="outline"
                      style={styles.flexHalf}
                      onPress={() => setSelectedPayslip(null)}
                    />
                  </View>
                </View>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

function RowItem({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}): React.JSX.Element {
  const { theme } = useTheme();
  return (
    <View style={styles.rowItem}>
      <Text style={[theme.typography.caption, { color: theme.colors.textMuted }]}>{label}</Text>
      <Text
        style={[
          theme.typography.bodyMedium,
          {
            color: highlight ? theme.colors.primary : theme.colors.textPrimary,
            fontWeight: highlight ? '700' : '500',
          },
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cardGap: {
    marginBottom: 16,
  },
  banner: {
    width: '100%',
  },
  rowItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  slipCard: {
    gap: 10,
  },
  slipHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  slipActions: {
    flexDirection: 'row',
    gap: 8,
  },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  flexCopy: {
    flex: 1,
    gap: 2,
  },
  flexHalf: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    maxHeight: '88%',
    padding: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
});
