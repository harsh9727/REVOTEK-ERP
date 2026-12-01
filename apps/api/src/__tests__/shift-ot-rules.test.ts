import { describe, expect, it } from 'vitest';
import { computeShiftMetrics } from '../modules/attendance/attendance.repository.js';
import {
  computeOvertimePay,
  DEFAULT_PAYROLL_POLICY,
  resolveEffectiveOvertimeMultiplier,
} from '../modules/payroll/payroll-attendance.js';

describe('Attendance shift IST (+05:30) grace & OT rules', () => {
  const morningShift = {
    startTime: '09:30',
    endTime: '18:30',
    graceMinutes: 15,
    breakMinutes: 60,
    overtimeEnabled: true,
  };

  it('treats check-ins up to 15m after 09:30 IST as on-time (lateMinutes = 0)', () => {
    const exactStart = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:00:00.000Z'), // 09:30 IST
      null,
    );
    expect(exactStart.lateMinutes).toBe(0);

    const withinGrace = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:15:00.000Z'), // 09:45 IST
      null,
    );
    expect(withinGrace.lateMinutes).toBe(0);
  });

  it('marks check-ins at 09:46 IST and 09:50 IST as late with full minutes', () => {
    const at0946 = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:16:00.000Z'), // 09:46 IST
      null,
    );
    expect(at0946.lateMinutes).toBe(16);

    const at0950 = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:20:00.000Z'), // 09:50 IST
      null,
    );
    expect(at0950.lateMinutes).toBe(20);
  });

  it('computes overtime only when overtimeEnabled is true and exit exceeds 15m past endTime IST', () => {
    const at1845 = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:00:00.000Z'), // 09:30 IST
      new Date('2026-12-01T13:15:00.000Z'), // 18:45 IST (exactly +15m)
    );
    expect(at1845.overtimeMinutes).toBe(0);

    const at1930 = computeShiftMetrics(
      morningShift,
      '2026-12-01',
      new Date('2026-12-01T04:00:00.000Z'), // 09:30 IST
      new Date('2026-12-01T14:00:00.000Z'), // 19:30 IST (+60m OT)
    );
    expect(at1930.overtimeMinutes).toBe(60);
    expect(at1930.workMinutes).toBe(540); // 600 raw - 60 break

    const disabledOt = computeShiftMetrics(
      { ...morningShift, overtimeEnabled: false },
      '2026-12-01',
      new Date('2026-12-01T04:00:00.000Z'),
      new Date('2026-12-01T14:00:00.000Z'),
    );
    expect(disabledOt.overtimeMinutes).toBe(0);
  });

  it('handles overnight IST shifts across midnight cleanly', () => {
    const nightShift = {
      startTime: '22:00',
      endTime: '06:00',
      graceMinutes: 15,
      breakMinutes: 60,
      overtimeEnabled: true,
    };

    const nightMetrics = computeShiftMetrics(
      nightShift,
      '2026-12-01',
      new Date('2026-12-01T16:50:00.000Z'), // 22:20 IST on Dec 1 (20m late)
      new Date('2026-12-02T01:30:00.000Z'), // 07:00 IST on Dec 2 (60m OT)
    );
    expect(nightMetrics.lateMinutes).toBe(20);
    expect(nightMetrics.earlyDepartureMinutes).toBe(0);
    expect(nightMetrics.overtimeMinutes).toBe(60);
  });
});

describe('Shift OT multiplier resolution in payroll', () => {
  it('uses assigned OT-enabled shift multiplier before payroll policy fallback', () => {
    const doubleOt = resolveEffectiveOvertimeMultiplier({
      shiftMultiplier: '2.00',
      shiftOvertimeEnabled: true,
      policyDefaultMultiplier: DEFAULT_PAYROLL_POLICY.defaultOvertimeRateMultiplier,
    });
    expect(doubleOt).toBe(2);

    const disabledShiftOt = resolveEffectiveOvertimeMultiplier({
      shiftMultiplier: '2.00',
      shiftOvertimeEnabled: false,
      policyDefaultMultiplier: 1.5,
    });
    expect(disabledShiftOt).toBe(1.5);

    const unassignedShift = resolveEffectiveOvertimeMultiplier({
      shiftMultiplier: null,
      shiftOvertimeEnabled: null,
      policyDefaultMultiplier: 1.5,
    });
    expect(unassignedShift).toBe(1.5);

    // 24,000 / (30 * 8) = 100/hr -> 2h @ 2.0x = 400
    const pay = computeOvertimePay({
      baseGrossPay: 24000,
      basisDays: 30,
      overtimeMinutes: 120,
      multiplier: doubleOt,
    });
    expect(pay).toBe(400);
  });
});
