import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DOCUMENT_STATUS_TRANSITIONS,
  convertLeadOptionsSchema,
  createAmcOpportunitySchema,
  createCrmCommunicationSchema,
  createCrmSiteVisitSchema,
  createEnquirySchema,
  createFollowUpSchema,
  createLeadSchema,
  createOpportunitySchema,
  CUSTOMER_STATUSES,
  PIPELINE_STAGE_PROBABILITY,
  PIPELINE_STAGES,
  updateLeadStageSchema,
  updateOpportunityStageSchema,
} from '@revotek/shared';
import { INITIAL_ROLES, PERMISSION_CATALOG } from '../db/seed/rbac-catalog.js';
import {
  assertCanAccessCrmRecord,
  canAccessCrmRecord,
  type CrmAccessScope,
} from '../modules/crm/crm.scope.js';

describe('CRM Lifecycle, RBAC & Commercial State Machine', () => {
  it('validates extended lead, enquiry, opportunity, site visit, communication & AMC schemas', () => {
    const lead = createLeadSchema.parse({
      leadDate: '2026-12-01',
      contactName: 'Ramesh Patel',
      companyName: 'Skyline Residency',
      phone: '9876543210',
      customerType: 'residential_society',
      requirementType: 'new_installation',
      elevatorCount: 2,
      estimatedValue: 1850000,
      priority: 'high',
      stage: 'new',
    });
    expect(lead.priority).toBe('high');
    expect(lead.customerType).toBe('residential_society');

    const enquiry = createEnquirySchema.parse({
      contactPerson: 'Suresh Shah',
      enquiryType: 'elevator_modernization',
      floorsCount: 12,
      elevatorsCount: 2,
      elevatorCapacityKg: 680,
      elevatorSpeedMps: '1.5',
      budget: 1400000,
    });
    expect(enquiry.floorsCount).toBe(12);

    const opp = createOpportunitySchema.parse({
      opportunityName: 'Skyline 2x MRL Supply',
      estimatedValue: 2200000,
      stage: 'negotiation',
    });
    expect(opp.stage).toBe('negotiation');

    const followUp = createFollowUpSchema.parse({
      leadId: '11111111-1111-4111-8111-111111111111',
      followUpType: 'quotation_followup',
      scheduledAt: '2026-12-05T11:00',
      nextFollowUpDate: '2026-12-10',
    });
    expect(followUp.status).toBe('scheduled');

    const visit = createCrmSiteVisitSchema.parse({
      visitDate: '2026-12-06',
      purpose: 'technical_inspection',
      technicalObservations: 'Shaft dimensions verified 1800x1900mm',
    });
    expect(visit.status).toBe('scheduled');

    const comm = createCrmCommunicationSchema.parse({
      communicationType: 'whatsapp',
      summary: 'Shared revised MRL quotation PDF',
    });
    expect(comm.isInternal).toBe(false);

    const amcOpp = createAmcOpportunitySchema.parse({
      customerId: '11111111-1111-4111-8111-111111111111',
      proposedAmcType: 'comprehensive',
      elevatorsCount: 3,
      expectedAmount: 90000,
    });
    expect(amcOpp.status).toBe('upcoming_expiry');

    const conv = convertLeadOptionsSchema.parse({ createSite: true, createOpportunity: true });
    expect(conv.createOpportunity).toBe(true);
    expect(CUSTOMER_STATUSES).toContain('potential');
    expect(CUSTOMER_STATUSES).toContain('blacklisted');
  });

  it('enforces pipeline probabilities and document approval transitions', () => {
    expect(PIPELINE_STAGES).toHaveLength(10);
    expect(PIPELINE_STAGE_PROBABILITY.won).toBe(100);
    expect(PIPELINE_STAGE_PROBABILITY.lost).toBe(0);
    expect(PIPELINE_STAGE_PROBABILITY.negotiation).toBe(90);

    expect(ALLOWED_DOCUMENT_STATUS_TRANSITIONS.draft).toContain('pending_approval');
    expect(ALLOWED_DOCUMENT_STATUS_TRANSITIONS.pending_approval).toContain('approved');
    expect(ALLOWED_DOCUMENT_STATUS_TRANSITIONS.sent).toContain('accepted');
    expect(ALLOWED_DOCUMENT_STATUS_TRANSITIONS.paid).toEqual([]);
    expect(ALLOWED_DOCUMENT_STATUS_TRANSITIONS.cancelled).toEqual([]);

    expect(updateLeadStageSchema.safeParse({ stage: 'won' }).success).toBe(true);
    expect(
      updateOpportunityStageSchema.safeParse({
        stage: 'lost',
        lostReasonCategory: 'price_too_high',
        lostReason: 'Competitor quote was 10% lower',
      }).success,
    ).toBe(true);
  });

  it('enforces CRM record-level IDOR scoping across sales_manager, sales_executive, and customer_care', () => {
    const managerScope: CrmAccessScope = {
      userId: 'u-mgr',
      roleCodes: ['sales_manager'],
      permissions: new Set(['leads.read', 'leads.assign']),
      isFullCrmAdmin: true,
      isSalesOrCareExecutive: false,
      canApproveWon: true,
      ownEmployeeId: 'e-mgr',
    };
    const salesExecScope: CrmAccessScope = {
      userId: 'u-exec1',
      roleCodes: ['sales_executive'],
      permissions: new Set(['leads.read', 'leads.update']),
      isFullCrmAdmin: false,
      isSalesOrCareExecutive: true,
      canApproveWon: false,
      ownEmployeeId: 'e-exec1',
    };
    const careScope: CrmAccessScope = {
      userId: 'u-care1',
      roleCodes: ['customer_care'],
      permissions: new Set(['leads.read', 'leads.create']),
      isFullCrmAdmin: false,
      isSalesOrCareExecutive: true,
      canApproveWon: false,
      ownEmployeeId: 'e-care1',
    };

    const foreignAssignedLead = { createdBy: 'u-other', assignedEmployeeId: 'e-exec2' };
    const ownCreatedLead = { createdBy: 'u-exec1', assignedEmployeeId: 'e-exec2' };
    const ownAssignedLead = { createdBy: 'u-mgr', assignedEmployeeId: 'e-exec1' };
    const unassignedLead = { createdBy: 'u-mgr', assignedEmployeeId: null };

    expect(canAccessCrmRecord(managerScope, foreignAssignedLead)).toBe(true);
    expect(canAccessCrmRecord(salesExecScope, ownCreatedLead)).toBe(true);
    expect(canAccessCrmRecord(salesExecScope, ownAssignedLead)).toBe(true);
    expect(canAccessCrmRecord(salesExecScope, foreignAssignedLead)).toBe(false);
    expect(() => assertCanAccessCrmRecord(salesExecScope, foreignAssignedLead)).toThrow();

    // Customer Care can view unassigned intake leads or their own, but not another exec's assigned lead
    expect(canAccessCrmRecord(careScope, unassignedLead)).toBe(true);
    expect(canAccessCrmRecord(careScope, foreignAssignedLead)).toBe(false);
  });

  it('includes hardened CRM & Customer permissions and customer_care role in RBAC seed catalog', () => {
    const permCodes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    expect(permCodes.has('leads.assign')).toBe(true);
    expect(permCodes.has('leads.delete')).toBe(true);
    expect(permCodes.has('crm.settings.manage')).toBe(true);
    expect(permCodes.has('customers.delete')).toBe(true);
    expect(permCodes.has('customers.export')).toBe(true);
    expect(permCodes.has('sites.update')).toBe(true);
    expect(permCodes.has('elevators.update')).toBe(true);

    const customerCare = INITIAL_ROLES.find((r) => r.code === 'customer_care');
    expect(customerCare).toBeDefined();
    expect(customerCare?.permissionCodes).toContain('leads.create');
    expect(customerCare?.permissionCodes).not.toContain('leads.delete');
    expect(customerCare?.permissionCodes).not.toContain('crm.settings.manage');

    const salesExec = INITIAL_ROLES.find((r) => r.code === 'sales_executive');
    expect(salesExec?.permissionCodes).not.toContain('leads.delete');
    expect(salesExec?.permissionCodes).not.toContain('estimates.approve');
  });
});
