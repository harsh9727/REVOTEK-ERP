import { describe, expect, it, vi } from 'vitest';
import {
  AMC_REPORT_TYPES,
  amcSettingsSchema,
  createAmcContractSchema,
  createAmcPackageSchema,
  renewAmcContractSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import { amcRepository } from '../modules/amc/amc.repository.js';
import { amcService } from '../modules/amc/amc.service.js';
import {
  canAccessAmcContract,
  canAccessAmcVisit,
  type AmcAccessScope,
} from '../modules/amc/amc.scope.js';
import {
  buildBillingMilestonesPlan,
  buildMultiElevatorVisitPlan,
  calculateAmcPricing,
  calculateGstBreakup,
  evaluateAmcComplaintCoverage,
  generateAmcVisitDates,
  isAmcStatusTransitionAllowed,
} from '../modules/amc/amc.utils.js';
import { ForbiddenError } from '../shared/errors/app-error.js';

function makeScope(overrides: Partial<AmcAccessScope>): AmcAccessScope {
  return {
    userId: 'user-1',
    roleCodes: ['technician'],
    permissions: new Set(['amc.read']),
    isFullAmcAccess: false,
    isTechnicianOnly: true,
    isSalesExecutiveOnly: false,
    ownEmployeeId: 'emp-tech-1',
    ...overrides,
  };
}

describe('Enterprise AMC Architecture, Scheduling, Pricing, Lifecycle & RBAC', () => {
  it('validates multi-elevator contract schemas, package templates & settings', () => {
    expect(AMC_REPORT_TYPES).toHaveLength(20);

    const noElevators = createAmcContractSchema.safeParse({
      customerId: '11111111-1111-4111-8111-111111111111',
      siteId: '22222222-2222-4222-8222-222222222222',
      planType: 'comprehensive',
      billingFrequency: 'quarterly',
      visitFrequency: 'monthly',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      contractValue: 120000,
      elevatorIds: [],
    });
    expect(noElevators.success).toBe(false);

    const invalidDates = renewAmcContractSchema.safeParse({
      startDate: '2027-05-01',
      endDate: '2027-01-01',
      contractValue: 90000,
    });
    expect(invalidDates.success).toBe(false);

    const validPkg = createAmcPackageSchema.safeParse({
      code: 'GOLD_2026',
      name: 'Comprehensive Gold Tier',
      planType: 'comprehensive',
      defaultPricePerElevator: 36000,
    });
    expect(validPkg.success).toBe(true);

    const validSettings = amcSettingsSchema.safeParse({
      reminderLeadDays: [60, 30, 15, 7, 1],
      requireApprovalForDiscountPercentAbove: 15,
    });
    expect(validSettings.success).toBe(true);
  });

  it('computes AMC discount, tax, GST breakup (CGST/SGST vs IGST) and exact billing milestones', () => {
    const pricing = calculateAmcPricing({
      baseAmount: 100000,
      discountType: 'percent',
      discountValue: 10,
      taxRatePercent: 18,
    });
    expect(pricing.discountAmount).toBe(10000);
    expect(pricing.taxableAmount).toBe(90000);
    expect(pricing.taxAmount).toBe(16200);
    expect(pricing.contractValue).toBe(106200);

    const intraState = calculateGstBreakup({
      amountBeforeTax: 90000,
      taxRatePercent: 18,
      isInterstateGst: false,
    });
    expect(intraState.cgstAmount).toBe(8100);
    expect(intraState.sgstAmount).toBe(8100);
    expect(intraState.igstAmount).toBe(0);

    const interState = calculateGstBreakup({
      amountBeforeTax: 90000,
      taxRatePercent: 18,
      isInterstateGst: true,
    });
    expect(interState.cgstAmount).toBe(0);
    expect(interState.igstAmount).toBe(16200);

    const milestones = buildBillingMilestonesPlan({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      billingFrequency: 'quarterly',
      taxableAmount: 100000,
      taxRatePercent: 18,
    });
    expect(milestones).toHaveLength(4);
    const totalBeforeTax = milestones.reduce((a, b) => a + b.amountBeforeTax, 0);
    expect(Math.round(totalBeforeTax * 100) / 100).toBe(100000);
  });

  it('generates holiday-aware dates and 1-visit-per-elevator multi-elevator PM visit plans', () => {
    // 2026-01-26 is Monday, 2026-02-01 is Sunday
    const dates = generateAmcVisitDates({
      startDate: '2026-01-26',
      endDate: '2026-04-30',
      visitFrequency: 'monthly',
      skipSundays: true,
      skipHolidays: true,
      holidayDates: new Set(['2026-01-26']),
    });
    expect(dates[0]).toBe('2026-01-27'); // Shifted past Republic Day holiday
    expect(dates).toHaveLength(4);

    // Multi-elevator plan: 3 elevators x 4 cycles = 12 distinct elevator visit rows sharing cycle group code
    const plan = buildMultiElevatorVisitPlan({
      contractNumber: 'AMC-2026-0001',
      elevatorIds: ['elv-1', 'elv-2', 'elv-3', 'elv-1'],
      visitDates: dates,
    });
    expect(plan).toHaveLength(12);
    expect(plan.filter((p) => p.scheduledDate === '2026-01-27')).toHaveLength(3);
    expect(new Set(plan.map((p) => `${p.elevatorId}:${p.scheduledDate}`)).size).toBe(12);
  });

  it('enforces AMC contract lifecycle transition matrix and RBAC permissions', () => {
    expect(isAmcStatusTransitionAllowed('draft', 'pending_approval')).toBe(true);
    expect(isAmcStatusTransitionAllowed('draft', 'active')).toBe(true);
    expect(isAmcStatusTransitionAllowed('active', 'on_hold')).toBe(true);
    expect(isAmcStatusTransitionAllowed('on_hold', 'active')).toBe(true);
    expect(isAmcStatusTransitionAllowed('renewed', 'active')).toBe(false);
    expect(isAmcStatusTransitionAllowed('terminated', 'active')).toBe(false);
    expect(isAmcStatusTransitionAllowed('cancelled', 'draft')).toBe(false);

    const permCodes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    for (const p of [
      'amc.read',
      'amc.create',
      'amc.update',
      'amc.delete',
      'amc.approve',
      'amc.visits.assign',
      'amc.billing.manage',
      'amc.settings.manage',
      'amc.export',
    ]) {
      expect(permCodes.has(p)).toBe(true);
    }

    const coordinator = INITIAL_ROLES.find((r) => r.code === 'service_coordinator')!;
    expect(coordinator.permissionCodes.includes('amc.delete')).toBe(false);
    expect(coordinator.permissionCodes.includes('amc.visits.assign')).toBe(true);

    const accountant = INITIAL_ROLES.find((r) => r.code === 'accountant')!;
    expect(accountant.permissionCodes.includes('amc.read')).toBe(true);
    expect(accountant.permissionCodes.includes('amc.billing.manage')).toBe(true);
  });

  it('evaluates breakdown complaint AMC coverage accurately across plan types and quotas', () => {
    const baseContract = {
      id: 'amc-1',
      contractNumber: 'AMC-2026-0010',
      status: 'active' as const,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      sparePartsIncluded: true,
      emergencyCalloutIncluded: true,
      includedCalloutsCount: 4,
      responseSlaHours: 2,
      resolutionSlaHours: 12,
    };

    expect(
      evaluateAmcComplaintCoverage({
        contract: { ...baseContract, planType: 'comprehensive' },
        incidentDate: '2026-06-15',
        usedCalloutsCount: 1,
      }).outcome,
    ).toBe('covered_comprehensive');

    expect(
      evaluateAmcComplaintCoverage({
        contract: { ...baseContract, planType: 'non_comprehensive', sparePartsIncluded: false },
        incidentDate: '2026-06-15',
        usedCalloutsCount: 1,
      }).outcome,
    ).toBe('labour_only_non_comprehensive');

    expect(
      evaluateAmcComplaintCoverage({
        contract: { ...baseContract, planType: 'comprehensive' },
        incidentDate: '2026-06-15',
        usedCalloutsCount: 4,
      }).outcome,
    ).toBe('out_of_scope');

    expect(
      evaluateAmcComplaintCoverage({
        contract: { ...baseContract, planType: 'comprehensive', status: 'expired' },
        incidentDate: '2026-06-15',
        usedCalloutsCount: 0,
      }).outcome,
    ).toBe('expired_or_inactive');

    expect(
      evaluateAmcComplaintCoverage({
        contract: null,
        incidentDate: '2026-06-15',
        usedCalloutsCount: 0,
      }).outcome,
    ).toBe('no_contract');
  });

  it('prevents technician and sales executive IDOR across unassigned AMC contracts and visits', () => {
    const techScope = makeScope({
      userId: 'tech-user',
      roleCodes: ['technician'],
      ownEmployeeId: 'emp-tech-1',
    });

    expect(
      canAccessAmcContract(techScope, {
        id: 'c1',
        technicianEmployeeId: 'emp-tech-1',
      }),
    ).toBe(true);

    expect(
      canAccessAmcContract(techScope, {
        id: 'c2',
        technicianEmployeeId: 'emp-other',
        salesOwnerId: 'emp-sales-1',
      }),
    ).toBe(false);

    expect(
      canAccessAmcVisit(techScope, {
        amcContractId: 'c2',
        assignedEmployeeId: 'emp-tech-1',
      }),
    ).toBe(true);

    expect(
      canAccessAmcVisit(techScope, {
        amcContractId: 'c2',
        assignedEmployeeId: 'emp-other',
      }),
    ).toBe(false);
  });

  it('blocks visit verification without amc.approve permission', async () => {
    vi.spyOn(amcRepository, 'findVisitById').mockResolvedValue({
      visit: {
        id: 'v-1',
        amcContractId: 'c-1',
        assignedEmployeeId: 'emp-coord-1',
      } as never,
      contract: {
        id: 'c-1',
        createdBy: 'coord-user',
        technicianEmployeeId: 'emp-coord-1',
        backupTechnicianEmployeeId: null,
        salesOwnerId: null,
      } as never,
    });

    await expect(
      amcService.updateVisit(
        'v-1',
        { status: 'verified' },
        {
          actorUserId: 'coord-user',
          ipAddress: null,
          requestId: 'req-verify',
          auth: {
            sessionId: 's1',
            csrfToken: 'c1',
            user: {
              id: 'coord-user',
              email: 'coord@revotek.in',
              fullName: 'Coordinator',
              phone: null,
              status: 'active',
              mustChangePassword: false,
              lastLoginAt: null,
            },
            roles: [{ id: 'r1', code: 'service_coordinator', name: 'Service Coordinator' }],
            permissions: ['amc.read', 'amc.update'],
          },
        },
      ),
    ).rejects.toThrow(ForbiddenError);

    vi.restoreAllMocks();
  });
});
