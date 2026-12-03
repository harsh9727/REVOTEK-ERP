import {
  ALLOWED_AMC_STATUS_TRANSITIONS,
  type AmcBillingFrequency,
  type AmcCoverageCheckResult,
  type AmcDiscountType,
  type AmcPlanType,
  type AmcStatus,
  type AmcVisitFrequency,
  type AmcVisitType,
} from '@revotek/shared';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface AmcPricingInput {
  baseAmount?: number;
  discountType?: AmcDiscountType;
  discountValue?: number;
  taxRatePercent?: number;
  contractValue?: number;
}

export interface AmcPricingResult {
  baseAmount: number;
  discountAmount: number;
  taxableAmount: number;
  taxRatePercent: number;
  taxAmount: number;
  contractValue: number;
}

export function calculateAmcPricing(input: AmcPricingInput): AmcPricingResult {
  const taxRate = input.taxRatePercent ?? 18;
  const discountType = input.discountType ?? 'none';
  const rawDiscount = Math.max(0, input.discountValue ?? 0);

  if (input.baseAmount !== undefined && input.baseAmount > 0) {
    const base = round2(input.baseAmount);
    const discountAmount =
      discountType === 'percent'
        ? round2(Math.min(base, (base * Math.min(100, rawDiscount)) / 100))
        : discountType === 'fixed'
          ? round2(Math.min(base, rawDiscount))
          : 0;
    const taxableAmount = round2(Math.max(0, base - discountAmount));
    const taxAmount = round2((taxableAmount * taxRate) / 100);
    const contractValue = round2(taxableAmount + taxAmount);
    return { baseAmount: base, discountAmount, taxableAmount, taxRatePercent: taxRate, taxAmount, contractValue };
  }

  const total = round2(Math.max(0, input.contractValue ?? 0));
  const divisor = 1 + taxRate / 100;
  const taxableAmount = divisor > 0 ? round2(total / divisor) : total;
  const taxAmount = round2(total - taxableAmount);
  return {
    baseAmount: taxableAmount,
    discountAmount: 0,
    taxableAmount,
    taxRatePercent: taxRate,
    taxAmount,
    contractValue: total,
  };
}

export function calculateGstBreakup(params: {
  amountBeforeTax: number;
  taxRatePercent: number;
  isInterstateGst: boolean;
}) {
  const taxable = round2(params.amountBeforeTax);
  const totalTax = round2((taxable * params.taxRatePercent) / 100);
  const cgstAmount = params.isInterstateGst ? 0 : round2(totalTax / 2);
  const sgstAmount = params.isInterstateGst ? 0 : round2(totalTax - cgstAmount);
  const igstAmount = params.isInterstateGst ? totalTax : 0;
  return {
    taxableAmount: taxable,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    grandTotal: round2(taxable + totalTax),
  };
}

export function isAmcStatusTransitionAllowed(fromStatus: AmcStatus, toStatus: AmcStatus): boolean {
  if (fromStatus === toStatus) return true;
  return (ALLOWED_AMC_STATUS_TRANSITIONS[fromStatus] ?? []).includes(toStatus);
}

export interface GenerateAmcVisitDatesOptions {
  startDate: string;
  endDate: string;
  visitFrequency: AmcVisitFrequency;
  customVisitIntervalDays?: number | null;
  preferredVisitDay?: number | null;
  skipSundays?: boolean;
  skipHolidays?: boolean;
  holidayDates?: Set<string>;
}

function addDaysUtc(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function shiftOffNonWorkingDay(
  isoDate: string,
  endDate: string,
  skipSundays: boolean,
  holidayDates?: Set<string>,
): string {
  let cursor = new Date(`${isoDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  for (let guard = 0; guard < 14; guard += 1) {
    const dayStr = cursor.toISOString().slice(0, 10);
    const isSunday = skipSundays && cursor.getUTCDay() === 0;
    const isHoliday = holidayDates?.has(dayStr) ?? false;
    if (!isSunday && !isHoliday) return dayStr;
    const next = addDaysUtc(cursor, 1);
    if (next > end) break;
    cursor = next;
  }
  return cursor.toISOString().slice(0, 10);
}

export function generateAmcVisitDates(options: GenerateAmcVisitDatesOptions): string[];
export function generateAmcVisitDates(
  startDate: string,
  endDate: string,
  visitFrequency: AmcVisitFrequency,
): string[];
export function generateAmcVisitDates(
  optionsOrStart: GenerateAmcVisitDatesOptions | string,
  maybeEndDate?: string,
  maybeFrequency?: AmcVisitFrequency,
): string[] {
  const options: GenerateAmcVisitDatesOptions =
    typeof optionsOrStart === 'string'
      ? {
          startDate: optionsOrStart,
          endDate: maybeEndDate ?? optionsOrStart,
          visitFrequency: maybeFrequency ?? 'monthly',
          skipSundays: false,
          skipHolidays: false,
        }
      : optionsOrStart;
  const {
    startDate,
    endDate,
    visitFrequency,
    customVisitIntervalDays,
    preferredVisitDay,
    skipSundays = true,
    skipHolidays = true,
    holidayDates,
  } = options;

  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const dates: string[] = [];
  const seen = new Set<string>();
  const holidays = skipHolidays ? holidayDates : undefined;

  let cursor = new Date(start.getTime());
  if (preferredVisitDay && preferredVisitDay >= 1 && preferredVisitDay <= 28) {
    cursor.setUTCDate(preferredVisitDay);
    if (cursor < start) {
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
      cursor.setUTCDate(preferredVisitDay);
    }
  }

  while (cursor <= end && dates.length < 120) {
    const rawIso = cursor.toISOString().slice(0, 10);
    const effective = shiftOffNonWorkingDay(rawIso, endDate, skipSundays, holidays);
    if (!seen.has(effective) && effective <= endDate) {
      seen.add(effective);
      dates.push(effective);
    }

    if (visitFrequency === 'weekly') {
      cursor = addDaysUtc(cursor, 7);
    } else if (visitFrequency === 'fortnightly') {
      cursor = addDaysUtc(cursor, 14);
    } else if (visitFrequency === 'custom') {
      cursor = addDaysUtc(cursor, Math.max(1, customVisitIntervalDays ?? 30));
    } else {
      const stepMonths =
        visitFrequency === 'monthly'
          ? 1
          : visitFrequency === 'bi_monthly'
            ? 2
            : visitFrequency === 'quarterly'
              ? 3
              : visitFrequency === 'half_yearly'
                ? 6
                : 12;
      cursor.setUTCMonth(cursor.getUTCMonth() + stepMonths);
      if (preferredVisitDay && preferredVisitDay >= 1 && preferredVisitDay <= 28) {
        cursor.setUTCDate(preferredVisitDay);
      }
    }
  }

  return dates;
}

export interface PlannedMultiElevatorVisit {
  elevatorId: string;
  scheduledDate: string;
  visitGroupCode: string;
  visitType: AmcVisitType;
}

export function buildMultiElevatorVisitPlan(params: {
  contractNumber: string;
  elevatorIds: string[];
  visitDates: string[];
  visitType?: AmcVisitType;
}): PlannedMultiElevatorVisit[] {
  const uniqueElevators = Array.from(new Set(params.elevatorIds));
  const visitType = params.visitType ?? 'preventive_maintenance';
  const rows: PlannedMultiElevatorVisit[] = [];

  for (const scheduledDate of params.visitDates) {
    const visitGroupCode = `${params.contractNumber}-${scheduledDate.replace(/-/g, '')}`;
    for (const elevatorId of uniqueElevators) {
      rows.push({
        elevatorId,
        scheduledDate,
        visitGroupCode,
        visitType,
      });
    }
  }
  return rows;
}

export interface PlannedBillingMilestone {
  milestoneNumber: number;
  milestoneLabel: string;
  dueDate: string;
  amountBeforeTax: number;
  taxRatePercent: number;
  taxAmount: number;
  totalAmount: number;
}

export function buildBillingMilestonesPlan(params: {
  startDate: string;
  endDate: string;
  billingFrequency: AmcBillingFrequency;
  taxableAmount: number;
  taxRatePercent: number;
}): PlannedBillingMilestone[] {
  const start = new Date(`${params.startDate}T00:00:00Z`);
  const end = new Date(`${params.endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
    return [];
  }

  const dueDates: Array<{ label: string; date: string }> = [];
  if (params.billingFrequency === 'one_time' || params.billingFrequency === 'custom') {
    dueDates.push({ label: 'Full Contract Billing', date: params.startDate });
  } else {
    const stepMonths =
      params.billingFrequency === 'monthly'
        ? 1
        : params.billingFrequency === 'quarterly'
          ? 3
          : params.billingFrequency === 'half_yearly'
            ? 6
            : 12;

    const cursor = new Date(start.getTime());
    let idx = 1;
    while (cursor <= end && dueDates.length < 36) {
      const prefix =
        params.billingFrequency === 'monthly'
          ? 'Month'
          : params.billingFrequency === 'quarterly'
            ? 'Quarter'
            : params.billingFrequency === 'half_yearly'
              ? 'Half-Year'
              : 'Year';
      dueDates.push({
        label: `${prefix} ${idx} AMC Installment`,
        date: cursor.toISOString().slice(0, 10),
      });
      cursor.setUTCMonth(cursor.getUTCMonth() + stepMonths);
      idx += 1;
    }
  }

  const count = Math.max(1, dueDates.length);
  const basePerMilestone = round2(params.taxableAmount / count);
  let allocatedBeforeTax = 0;

  return dueDates.map((d, i) => {
    const isLast = i === count - 1;
    const beforeTax = isLast
      ? round2(Math.max(0, params.taxableAmount - allocatedBeforeTax))
      : basePerMilestone;
    allocatedBeforeTax = round2(allocatedBeforeTax + beforeTax);
    const taxAmount = round2((beforeTax * params.taxRatePercent) / 100);
    return {
      milestoneNumber: i + 1,
      milestoneLabel: d.label,
      dueDate: d.date,
      amountBeforeTax: beforeTax,
      taxRatePercent: params.taxRatePercent,
      taxAmount,
      totalAmount: round2(beforeTax + taxAmount),
    };
  });
}

export function evaluateAmcComplaintCoverage(params: {
  contract: {
    id: string;
    contractNumber: string;
    planType: AmcPlanType;
    status: AmcStatus;
    startDate: string;
    endDate: string;
    sparePartsIncluded: boolean;
    emergencyCalloutIncluded: boolean;
    includedCalloutsCount: number;
    responseSlaHours: number;
    resolutionSlaHours: number;
  } | null;
  incidentDate: string;
  usedCalloutsCount: number;
}): AmcCoverageCheckResult {
  const c = params.contract;
  if (!c) {
    return {
      covered: false,
      outcome: 'no_contract',
      amcContractId: null,
      contractNumber: null,
      planType: null,
      sparePartsIncluded: false,
      emergencyCalloutIncluded: false,
      includedCalloutsCount: 0,
      usedCalloutsCount: 0,
      responseSlaHours: null,
      resolutionSlaHours: null,
      message: 'No AMC contract covers this site/elevator.',
    };
  }

  const inTerm = params.incidentDate >= c.startDate && params.incidentDate <= c.endDate;
  if (c.status !== 'active' || !inTerm) {
    return {
      covered: false,
      outcome: 'expired_or_inactive',
      amcContractId: c.id,
      contractNumber: c.contractNumber,
      planType: c.planType,
      sparePartsIncluded: false,
      emergencyCalloutIncluded: false,
      includedCalloutsCount: c.includedCalloutsCount,
      usedCalloutsCount: params.usedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      message: `Contract ${c.contractNumber} is ${c.status} or outside term (${c.startDate} to ${c.endDate}).`,
    };
  }

  if (!c.emergencyCalloutIncluded) {
    return {
      covered: false,
      outcome: 'out_of_scope',
      amcContractId: c.id,
      contractNumber: c.contractNumber,
      planType: c.planType,
      sparePartsIncluded: c.sparePartsIncluded,
      emergencyCalloutIncluded: false,
      includedCalloutsCount: c.includedCalloutsCount,
      usedCalloutsCount: params.usedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      message: `Contract ${c.contractNumber} excludes emergency breakdown callouts.`,
    };
  }

  if (c.includedCalloutsCount > 0 && params.usedCalloutsCount >= c.includedCalloutsCount) {
    return {
      covered: false,
      outcome: 'out_of_scope',
      amcContractId: c.id,
      contractNumber: c.contractNumber,
      planType: c.planType,
      sparePartsIncluded: c.sparePartsIncluded,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: c.includedCalloutsCount,
      usedCalloutsCount: params.usedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      message: `Contract ${c.contractNumber} included callout quota (${c.includedCalloutsCount}) exhausted; billable visit.`,
    };
  }

  if (c.planType === 'comprehensive') {
    return {
      covered: true,
      outcome: 'covered_comprehensive',
      amcContractId: c.id,
      contractNumber: c.contractNumber,
      planType: c.planType,
      sparePartsIncluded: true,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: c.includedCalloutsCount,
      usedCalloutsCount: params.usedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      message: `Covered under Comprehensive AMC ${c.contractNumber} (Labour + Spares included).`,
    };
  }

  if (c.planType === 'semi_comprehensive') {
    return {
      covered: true,
      outcome: 'covered_semi_comprehensive',
      amcContractId: c.id,
      contractNumber: c.contractNumber,
      planType: c.planType,
      sparePartsIncluded: c.sparePartsIncluded,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: c.includedCalloutsCount,
      usedCalloutsCount: params.usedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      message: `Covered under Semi-Comprehensive AMC ${c.contractNumber} (Selected spares covered).`,
    };
  }

  return {
    covered: true,
    outcome: 'labour_only_non_comprehensive',
    amcContractId: c.id,
    contractNumber: c.contractNumber,
    planType: c.planType,
    sparePartsIncluded: false,
    emergencyCalloutIncluded: true,
    includedCalloutsCount: c.includedCalloutsCount,
    usedCalloutsCount: params.usedCalloutsCount,
    responseSlaHours: c.responseSlaHours,
    resolutionSlaHours: c.resolutionSlaHours,
    message: `Covered under Non-Comprehensive AMC ${c.contractNumber} (Labour covered; spare parts chargeable).`,
  };
}
