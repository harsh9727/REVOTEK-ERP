import type { PayrollPolicy } from '@revotek/shared';

export const DEFAULT_PAYROLL_POLICY: PayrollPolicy = {
  weeklyOffDays: [0],
  halfDayWeight: 0.5,
  absentDeductionFactor: 1,
  lateGraceCountForHalfDay: 3,
  treatMissingDaysAsAbsent: false,
  prorationBasis: 'calendar_days',
  requireApprovedAttendance: true,
  enableAutoStatutoryCalculation: false,
  pfEmployeeRatePercent: 12,
  pfBasicWageCap: 15000,
  esiEmployeeRatePercent: 0.75,
  esiGrossWageCeiling: 21000,
  defaultProfessionalTax: 200,
  overtimeRequiresApproval: true,
  defaultOvertimeRateMultiplier: 1.5,
  allowInstallmentAdvanceRecovery: true,
};

export interface AttendanceRecordLike {
  employeeId: string;
  attendanceDate: string;
  status:
    | 'present'
    | 'absent'
    | 'half_day'
    | 'late'
    | 'on_leave'
    | 'holiday'
    | 'weekend'
    | 'wfh';
  overtimeMinutes?: number;
  overtimeApproved?: boolean;
}

export interface ApprovedLeaveLike {
  employeeId: string;
  startDate: string;
  endDate: string;
  isPaid: boolean;
}

export interface HolidayLike {
  holidayDate: string;
  isOptional: boolean;
}

export interface MonthlyAttendanceBreakdown {
  calendarDays: number;
  /** Days of the month the person was employed. Missing means the whole month. */
  employedDays?: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  paidLeaves: number;
  unpaidLeaves: number;
  weeklyOffs: number;
  publicHolidays: number;
  lateDays: number;
  approvedOvertimeMinutes?: number;
}

export function roundCurrency(n: number): number {
  return Math.round(n * 100) / 100;
}

function roundHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

export function getMonthDateRange(payrollMonth: string): {
  startDate: string;
  endDate: string;
  calendarDays: number;
} {
  const [yearStr, monthStr] = payrollMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${payrollMonth}-01`,
    endDate: `${payrollMonth}-${String(lastDay).padStart(2, '0')}`,
    calendarDays: lastDay,
  };
}

/** First and last day of the month a person was employed, or null when they were not employed at all. */
export function getEmployedWindow(
  payrollMonth: string,
  joiningDate?: string | null,
  exitDate?: string | null,
): { from: string; to: string; employedDays: number } | null {
  const { startDate, endDate } = getMonthDateRange(payrollMonth);
  const from = joiningDate && joiningDate > startDate ? joiningDate : startDate;
  const to = exitDate && exitDate < endDate ? exitDate : endDate;
  if (from > to) return null;
  return { from, to, employedDays: Number(to.slice(8)) - Number(from.slice(8)) + 1 };
}

/**
 * An approved review replaces the computed day counts. For someone who joined or left during the month it
 * must not cover more days than they were employed; otherwise it has to be approved again.
 */
export function reviewFitsEmployedDays(
  review: {
    presentDays: string | number;
    absentDays: string | number;
    halfDays: string | number;
    paidLeaves: string | number;
    unpaidLeaves: string | number;
    weeklyOffs: string | number;
    publicHolidays: string | number;
  },
  employedDays: number,
  calendarDays: number,
): boolean {
  if (employedDays >= calendarDays) return true;
  const reviewedDays =
    Number(review.presentDays) +
    Number(review.absentDays) +
    Number(review.halfDays) +
    Number(review.paidLeaves) +
    Number(review.unpaidLeaves) +
    Number(review.weeklyOffs) +
    Number(review.publicHolidays);
  return reviewedDays <= employedDays;
}

export function aggregateEmployeeMonthAttendance(params: {
  payrollMonth: string;
  policy: PayrollPolicy;
  records: AttendanceRecordLike[];
  approvedLeaves: ApprovedLeaveLike[];
  holidays: HolidayLike[];
  joiningDate?: string | null;
  exitDate?: string | null;
}): MonthlyAttendanceBreakdown {
  const { payrollMonth, policy, records, approvedLeaves, holidays } = params;
  const { calendarDays } = getMonthDateRange(payrollMonth);
  const [yearStr, monthStr] = payrollMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  const recByDate = new Map(records.map((r) => [r.attendanceDate, r]));
  const employed = getEmployedWindow(payrollMonth, params.joiningDate, params.exitDate);
  const holidaySet = new Set(holidays.filter((h) => !h.isOptional).map((h) => h.holidayDate));
  const weeklyOffSet = new Set(policy.weeklyOffDays);

  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let paidLeaves = 0;
  let unpaidLeaves = 0;
  let weeklyOffs = 0;
  let publicHolidays = 0;
  let lateDays = 0;
  let approvedOvertimeMinutes = 0;

  for (let d = 1; d <= calendarDays; d += 1) {
    const iso = `${yearStr}-${monthStr}-${String(d).padStart(2, '0')}`;
    if (!employed || iso < employed.from || iso > employed.to) continue;
    const dayOfWeek = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    const rec = recByDate.get(iso);

    if (rec?.overtimeMinutes) {
      if (!policy.overtimeRequiresApproval || rec.overtimeApproved) {
        approvedOvertimeMinutes += rec.overtimeMinutes;
      }
    }

    if (rec) {
      switch (rec.status) {
        case 'present':
        case 'wfh':
          presentDays += 1;
          break;
        case 'late':
          presentDays += 1;
          lateDays += 1;
          break;
        case 'half_day':
          halfDays += 1;
          break;
        case 'absent':
          absentDays += 1;
          break;
        case 'holiday':
          publicHolidays += 1;
          break;
        case 'weekend':
          weeklyOffs += 1;
          break;
        case 'on_leave': {
          const matchingLeave = approvedLeaves.find(
            (l) => iso >= l.startDate && iso <= l.endDate,
          );
          if (matchingLeave?.isPaid) {
            paidLeaves += 1;
          } else {
            unpaidLeaves += 1;
          }
          break;
        }
      }
      continue;
    }

    const matchingLeave = approvedLeaves.find((l) => iso >= l.startDate && iso <= l.endDate);
    if (matchingLeave) {
      if (matchingLeave.isPaid) {
        paidLeaves += 1;
      } else {
        unpaidLeaves += 1;
      }
      continue;
    }

    if (holidaySet.has(iso)) {
      publicHolidays += 1;
      continue;
    }

    if (weeklyOffSet.has(dayOfWeek)) {
      weeklyOffs += 1;
      continue;
    }

    if (policy.treatMissingDaysAsAbsent) {
      absentDays += 1;
    } else {
      presentDays += 1;
    }
  }

  return {
    calendarDays,
    employedDays: employed?.employedDays ?? 0,
    presentDays,
    absentDays,
    halfDays,
    paidLeaves,
    unpaidLeaves,
    weeklyOffs,
    publicHolidays,
    lateDays,
    approvedOvertimeMinutes,
  };
}

export function computeProratedSalaryFromAttendance(params: {
  breakdown: MonthlyAttendanceBreakdown;
  baseGrossPay: number;
  policy: PayrollPolicy;
}): {
  payableDays: number;
  attendanceDeduction: number;
  earnedGrossPay: number;
} {
  const { breakdown, baseGrossPay, policy } = params;
  const latePenaltyHalfDays =
    policy.lateGraceCountForHalfDay > 0
      ? Math.floor(breakdown.lateDays / policy.lateGraceCountForHalfDay)
      : 0;

  const halfDayDeductions = (breakdown.halfDays + latePenaltyHalfDays) * policy.halfDayWeight;
  const unpaidEquivalent = roundHalf(
    breakdown.absentDays * policy.absentDeductionFactor +
      breakdown.unpaidLeaves +
      halfDayDeductions,
  );

  const basisDays = policy.prorationBasis === 'fixed_30' ? 30 : breakdown.calendarDays;
  // A joiner or leaver can earn at most the days they were employed; a full month earns the whole basis.
  const employedDays = breakdown.employedDays ?? breakdown.calendarDays;
  const maxPayableDays =
    employedDays < breakdown.calendarDays ? Math.min(basisDays, employedDays) : basisDays;
  const payableDays = Math.max(0, roundHalf(maxPayableDays - unpaidEquivalent));
  const payRatio = basisDays > 0 ? Math.min(1, payableDays / basisDays) : 0;
  const earnedGrossPay = roundCurrency(baseGrossPay * payRatio);
  const attendanceDeduction = Math.max(0, roundCurrency(baseGrossPay - earnedGrossPay));

  return {
    payableDays,
    attendanceDeduction,
    earnedGrossPay,
  };
}

export function computeStatutoryDeductions(params: {
  basicPay: number;
  earnedGrossPay: number;
  pfDeduction: number;
  esiDeduction: number;
  professionalTax: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
  policy: PayrollPolicy;
}): {
  pf: number;
  esi: number;
  pt: number;
  total: number;
} {
  const {
    basicPay,
    earnedGrossPay,
    pfDeduction,
    esiDeduction,
    professionalTax,
    pfApplicable,
    esiApplicable,
    ptApplicable,
    policy,
  } = params;

  if (!policy.enableAutoStatutoryCalculation) {
    const pf = pfApplicable ? roundCurrency(pfDeduction) : 0;
    const esi = esiApplicable ? roundCurrency(esiDeduction) : 0;
    const pt = ptApplicable ? roundCurrency(professionalTax) : 0;
    return { pf, esi, pt, total: roundCurrency(pf + esi + pt) };
  }

  const pfWage = Math.min(basicPay, policy.pfBasicWageCap);
  const pf = pfApplicable ? roundCurrency(pfWage * (policy.pfEmployeeRatePercent / 100)) : 0;

  const esi =
    esiApplicable && earnedGrossPay <= policy.esiGrossWageCeiling
      ? Math.ceil(earnedGrossPay * (policy.esiEmployeeRatePercent / 100))
      : 0;

  const pt =
    ptApplicable && earnedGrossPay >= 12000
      ? roundCurrency(professionalTax > 0 ? professionalTax : policy.defaultProfessionalTax)
      : 0;

  return {
    pf,
    esi,
    pt,
    total: roundCurrency(pf + esi + pt),
  };
}

/**
 * Resolves the overtime rate multiplier for an employee: prefers their assigned
 * OT-enabled shift multiplier and falls back to the organization payroll policy.
 */
export function resolveEffectiveOvertimeMultiplier(params: {
  shiftMultiplier?: string | number | null;
  shiftOvertimeEnabled?: boolean | null;
  policyDefaultMultiplier: number;
}): number {
  const { shiftMultiplier, shiftOvertimeEnabled, policyDefaultMultiplier } = params;
  if (shiftOvertimeEnabled === false) {
    return policyDefaultMultiplier;
  }
  if (shiftMultiplier !== null && shiftMultiplier !== undefined && shiftMultiplier !== '') {
    const parsed = Number(shiftMultiplier);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return parsed;
    }
  }
  return policyDefaultMultiplier;
}

export function computeOvertimePay(params: {
  baseGrossPay: number;
  basisDays: number;
  overtimeMinutes: number;
  multiplier: number;
}): number {
  const { baseGrossPay, basisDays, overtimeMinutes, multiplier } = params;
  if (overtimeMinutes <= 0 || baseGrossPay <= 0 || basisDays <= 0) return 0;
  const hourlyRate = baseGrossPay / (basisDays * 8);
  return roundCurrency((overtimeMinutes / 60) * hourlyRate * multiplier);
}
