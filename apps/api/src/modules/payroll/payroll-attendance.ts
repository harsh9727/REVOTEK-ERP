import type { PayrollPolicy } from '@revotek/shared';

export const DEFAULT_PAYROLL_POLICY: PayrollPolicy = {
  weeklyOffDays: [0],
  halfDayWeight: 0.5,
  absentDeductionFactor: 1,
  lateGraceCountForHalfDay: 3,
  treatMissingDaysAsAbsent: true,
  prorationBasis: 'calendar_days',
  requireApprovedAttendance: true,
};

export interface AttendanceRecordSource {
  employeeId: string;
  attendanceDate: string;
  status: 'present' | 'absent' | 'half_day' | 'late' | 'on_leave' | 'holiday' | 'weekend';
}

export interface ApprovedLeaveSource {
  employeeId: string;
  startDate: string;
  endDate: string;
  isPaid: boolean;
}

export interface HolidaySource {
  holidayDate: string;
  isOptional: boolean;
}

export interface AttendanceDayBreakdown {
  calendarDays: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  paidLeaves: number;
  unpaidLeaves: number;
  weeklyOffs: number;
  publicHolidays: number;
  lateDays: number;
}

export function roundCurrency(n: number): number {
  return Math.round(n * 100) / 100;
}

export function roundDays(n: number): number {
  return Math.round(n * 10) / 10;
}

export function getMonthDateRange(payrollMonth: string): {
  startDate: string;
  endDate: string;
  calendarDays: number;
  year: number;
  month: number;
} {
  const year = Number(payrollMonth.slice(0, 4));
  const month = Number(payrollMonth.slice(5, 7));
  const calendarDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    year,
    month,
    calendarDays,
    startDate: `${payrollMonth}-01`,
    endDate: `${payrollMonth}-${String(calendarDays).padStart(2, '0')}`,
  };
}

/**
 * Aggregates one employee's daily attendance, approved leaves, holidays, and weekly offs
 * across every calendar date in the target payroll month.
 */
export function aggregateEmployeeMonthAttendance(params: {
  payrollMonth: string;
  policy: PayrollPolicy;
  records: AttendanceRecordSource[];
  approvedLeaves: ApprovedLeaveSource[];
  holidays: HolidaySource[];
}): AttendanceDayBreakdown {
  const { year, month, calendarDays } = getMonthDateRange(params.payrollMonth);
  const recordByDate = new Map(params.records.map((r) => [r.attendanceDate, r.status]));
  const holidaySet = new Set(params.holidays.filter((h) => !h.isOptional).map((h) => h.holidayDate));

  const findLeavePaidFlag = (dateStr: string): boolean | null => {
    const match = params.approvedLeaves.find(
      (lv) => dateStr >= lv.startDate && dateStr <= lv.endDate,
    );
    return match ? match.isPaid : null;
  };

  let presentDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let paidLeaves = 0;
  let unpaidLeaves = 0;
  let weeklyOffs = 0;
  let publicHolidays = 0;
  let lateDays = 0;

  for (let day = 1; day <= calendarDays; day += 1) {
    const dateStr = `${params.payrollMonth}-${String(day).padStart(2, '0')}`;
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const recStatus = recordByDate.get(dateStr);

    if (recStatus === 'present') {
      presentDays += 1;
    } else if (recStatus === 'late') {
      presentDays += 1;
      lateDays += 1;
    } else if (recStatus === 'half_day') {
      halfDays += 1;
    } else if (recStatus === 'absent') {
      absentDays += 1;
    } else if (recStatus === 'holiday') {
      publicHolidays += 1;
    } else if (recStatus === 'weekend') {
      weeklyOffs += 1;
    } else if (recStatus === 'on_leave') {
      const isPaid = findLeavePaidFlag(dateStr);
      if (isPaid === true) {
        paidLeaves += 1;
      } else {
        unpaidLeaves += 1;
      }
    } else if (holidaySet.has(dateStr)) {
      publicHolidays += 1;
    } else if (params.policy.weeklyOffDays.includes(dayOfWeek)) {
      weeklyOffs += 1;
    } else {
      const isPaid = findLeavePaidFlag(dateStr);
      if (isPaid === true) {
        paidLeaves += 1;
      } else if (isPaid === false) {
        unpaidLeaves += 1;
      } else if (params.policy.treatMissingDaysAsAbsent) {
        absentDays += 1;
      } else {
        presentDays += 1;
      }
    }
  }

  return {
    calendarDays,
    presentDays,
    absentDays,
    halfDays,
    paidLeaves,
    unpaidLeaves,
    weeklyOffs,
    publicHolidays,
    lateDays,
  };
}

/**
 * Computes payable days, attendance deduction, and prorated gross pay from day counts
 * and the active company payroll policy.
 */
export function computeProratedSalaryFromAttendance(params: {
  breakdown: Omit<AttendanceDayBreakdown, 'lateDays'> & { lateDays?: number };
  baseGrossPay: number;
  policy: PayrollPolicy;
}): {
  payableDays: number;
  attendanceDeduction: number;
  earnedGrossPay: number;
} {
  const { breakdown, baseGrossPay, policy } = params;
  const activePaidPresence = breakdown.presentDays + breakdown.halfDays + breakdown.paidLeaves;

  if (activePaidPresence <= 0) {
    return {
      payableDays: 0,
      attendanceDeduction: roundCurrency(baseGrossPay),
      earnedGrossPay: 0,
    };
  }

  const lateHalfDayPenalties =
    policy.lateGraceCountForHalfDay > 0 && (breakdown.lateDays ?? 0) > 0
      ? Math.floor((breakdown.lateDays ?? 0) / policy.lateGraceCountForHalfDay)
      : 0;

  const extraAbsentPenaltyDays =
    policy.absentDeductionFactor > 1
      ? breakdown.absentDays * (policy.absentDeductionFactor - 1)
      : 0;

  const rawPayable =
    breakdown.presentDays +
    breakdown.halfDays * policy.halfDayWeight +
    breakdown.paidLeaves +
    breakdown.weeklyOffs +
    breakdown.publicHolidays -
    lateHalfDayPenalties * policy.halfDayWeight -
    extraAbsentPenaltyDays;

  const basisDays = policy.prorationBasis === 'fixed_30' ? 30 : breakdown.calendarDays;
  const payableDays = roundDays(Math.max(0, Math.min(basisDays, rawPayable)));
  const earnedGrossPay = roundCurrency(
    Math.min(baseGrossPay, (baseGrossPay / Math.max(1, basisDays)) * payableDays),
  );
  const attendanceDeduction = roundCurrency(Math.max(0, baseGrossPay - earnedGrossPay));

  return { payableDays, attendanceDeduction, earnedGrossPay };
}
