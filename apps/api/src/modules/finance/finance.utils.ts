import { sql } from 'drizzle-orm';
import type { DashboardPeriodPreset } from '@revotek/shared';
import { GSTIN_REGEX } from '@revotek/shared';

export function toPaise(amount: number | string): number {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function round2(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function splitGstAmount(
  taxableAmount: number,
  gstRatePercent: number,
  isInterstate: boolean,
): {
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  totalAmount: number;
} {
  const taxablePaise = toPaise(taxableAmount);
  const totalTaxPaise = Math.round(taxablePaise * (Number(gstRatePercent) / 100));
  if (isInterstate) {
    return {
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: fromPaise(totalTaxPaise),
      gstAmount: fromPaise(totalTaxPaise),
      totalAmount: fromPaise(taxablePaise + totalTaxPaise),
    };
  }
  const cgstPaise = Math.floor(totalTaxPaise / 2);
  const sgstPaise = totalTaxPaise - cgstPaise;
  return {
    cgstAmount: fromPaise(cgstPaise),
    sgstAmount: fromPaise(sgstPaise),
    igstAmount: 0,
    gstAmount: fromPaise(totalTaxPaise),
    totalAmount: fromPaise(taxablePaise + totalTaxPaise),
  };
}

export function isValidGstin(gstin: string | null | undefined): boolean {
  if (!gstin || gstin.trim() === '') return true;
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export function maskBankAccountNumber(
  accountNumber: string | null | undefined,
  revealFull: boolean,
): string | null {
  if (!accountNumber) return null;
  const trimmed = accountNumber.trim();
  if (!trimmed) return null;
  if (revealFull) return trimmed;
  if (trimmed.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}

export function getFinancialYearForDate(dateStr: string, startMonth = 4): string {
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  const year = Number.isNaN(parsed.getTime()) ? new Date().getUTCFullYear() : parsed.getUTCFullYear();
  const month = Number.isNaN(parsed.getTime()) ? new Date().getUTCMonth() + 1 : parsed.getUTCMonth() + 1;
  const fyStartYear = month >= startMonth ? year : year - 1;
  return `FY${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`;
}

export function resolveDashboardDateRange(
  period: DashboardPeriodPreset,
  customFrom?: string,
  customTo?: string,
  fyStartMonth = 4,
): { fromDate: string; toDate: string; financialYear: string } {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = now.getUTCMonth();
  const dd = now.getUTCDate();

  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const todayStr = fmt(new Date(Date.UTC(yyyy, mm, dd)));

  if (period === 'custom' && customFrom && customTo) {
    return {
      fromDate: customFrom,
      toDate: customTo,
      financialYear: getFinancialYearForDate(customFrom, fyStartMonth),
    };
  }
  if (period === 'today') {
    return {
      fromDate: todayStr,
      toDate: todayStr,
      financialYear: getFinancialYearForDate(todayStr, fyStartMonth),
    };
  }
  if (period === 'this_week') {
    const day = now.getUTCDay();
    const diffToMon = day === 0 ? 6 : day - 1;
    const start = new Date(Date.UTC(yyyy, mm, dd - diffToMon));
    return {
      fromDate: fmt(start),
      toDate: todayStr,
      financialYear: getFinancialYearForDate(todayStr, fyStartMonth),
    };
  }
  if (period === 'this_month') {
    const start = new Date(Date.UTC(yyyy, mm, 1));
    return {
      fromDate: fmt(start),
      toDate: todayStr,
      financialYear: getFinancialYearForDate(todayStr, fyStartMonth),
    };
  }
  if (period === 'last_month') {
    const start = new Date(Date.UTC(yyyy, mm - 1, 1));
    const end = new Date(Date.UTC(yyyy, mm, 0));
    return {
      fromDate: fmt(start),
      toDate: fmt(end),
      financialYear: getFinancialYearForDate(fmt(start), fyStartMonth),
    };
  }
  if (period === 'this_quarter') {
    const quarterStartMonth = Math.floor(mm / 3) * 3;
    const start = new Date(Date.UTC(yyyy, quarterStartMonth, 1));
    return {
      fromDate: fmt(start),
      toDate: todayStr,
      financialYear: getFinancialYearForDate(todayStr, fyStartMonth),
    };
  }

  // Default: this_fy
  const currentMonth1 = mm + 1;
  const fyStartYear = currentMonth1 >= fyStartMonth ? yyyy : yyyy - 1;
  const fyStart = new Date(Date.UTC(fyStartYear, fyStartMonth - 1, 1));
  return {
    fromDate: fmt(fyStart),
    toDate: todayStr,
    financialYear: `FY${fyStartYear}-${String((fyStartYear + 1) % 100).padStart(2, '0')}`,
  };
}

export async function generateNextFinanceSequenceNumber(
  tx: { execute: (query: ReturnType<typeof sql>) => Promise<unknown> },
  tableName: string,
  columnName: string,
  prefix: string,
  lockId: number,
  padDigits = 4,
): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${lockId})`);
  const safePattern = `${prefix}%`;
  const res = (await tx.execute(
    sql.raw(
      `SELECT COALESCE(MAX(NULLIF(regexp_replace("${columnName}", '^.*-', ''), '')::int), 0) AS max_seq FROM "${tableName}" WHERE "${columnName}" LIKE '${safePattern.replace(/'/g, "''")}'`,
    ),
  )) as { rows?: Array<{ max_seq?: number | string }> };
  const maxSeq = Number(res.rows?.[0]?.max_seq ?? 0);
  return `${prefix}${String(maxSeq + 1).padStart(padDigits, '0')}`;
}
