import { and, asc, desc, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  AmcOpportunityItem,
  CreateAmcOpportunityInput,
  CreateCrmCommunicationInput,
  CreateCrmSiteVisitInput,
  CreateServiceCatalogueInput,
  CrmCommunicationItem,
  CrmSiteVisitItem,
  ServiceCatalogueItem,
  UpdateAmcOpportunityInput,
  UpdateCrmSiteVisitInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContracts,
  crmAmcOpportunities,
  crmCommunications,
  crmLostReasons,
  crmServiceCatalogue,
  crmSiteVisits,
  customers,
  elevators,
  employees,
  leads,
  sites,
  users,
} from '../../db/schema/index.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import type { CrmAccessScope } from './crm.scope.js';

const DEFAULT_SERVICES: Array<CreateServiceCatalogueInput> = [
  { code: 'NEW_INSTALL', name: 'New Elevator Installation', category: 'new_installation', description: 'Complete traction/MRL/hydraulic lift supply & installation', defaultPriceReference: 1200000, isActive: true },
  { code: 'AMC', name: 'Elevator AMC', category: 'elevator_amc', description: 'Comprehensive / non-comprehensive annual maintenance contract', defaultPriceReference: 48000, isActive: true },
  { code: 'REPAIR', name: 'Elevator Repair & Maintenance', category: 'elevator_repair', description: 'Component repair and corrective elevator service', defaultPriceReference: 15000, isActive: true },
  { code: 'MODERNIZE', name: 'Elevator Modernization', category: 'elevator_modernization', description: 'Controller, drive, cabin, and door modernization package', defaultPriceReference: 450000, isActive: true },
  { code: 'BREAKDOWN', name: 'Emergency Breakdown Service', category: 'emergency_breakdown', description: 'Priority 24x7 breakdown rescue & rectification', defaultPriceReference: 5000, isActive: true },
  { code: 'INSPECT', name: 'Elevator Safety Inspection', category: 'other', description: 'Technical safety & compliance audit', defaultPriceReference: 4000, isActive: true },
  { code: 'REPLACE', name: 'Elevator Replacement', category: 'elevator_replacement', description: 'Old lift dismantling and full replacement', defaultPriceReference: 1400000, isActive: true },
  { code: 'SPARES', name: 'Spare Parts & Components', category: 'other', description: 'Authorized elevator spares supply', defaultPriceReference: 8000, isActive: true },
];

const DEFAULT_LOST_REASONS = [
  { code: 'price_too_high', label: 'Price Too High' },
  { code: 'competitor_selected', label: 'Competitor Selected' },
  { code: 'customer_not_interested', label: 'Customer Not Interested' },
  { code: 'budget_not_available', label: 'Budget Not Available' },
  { code: 'project_cancelled', label: 'Project Cancelled' },
  { code: 'no_response', label: 'No Response' },
  { code: 'requirement_postponed', label: 'Requirement Postponed' },
  { code: 'existing_vendor_continued', label: 'Existing Vendor Continued' },
  { code: 'other', label: 'Other' },
];

async function nextOpSeq(prefix: string, table: typeof crmSiteVisits | typeof crmAmcOpportunities, col: typeof crmSiteVisits.visitNumber | typeof crmAmcOpportunities.opportunityNumber) {
  const db = getDb();
  const [maxRow] = await db
    .select({
      maxSeq: sql<number>`COALESCE(MAX(NULLIF(regexp_replace(${col}, ${`^${prefix}-`}, ''), '')::int), 0)`,
    })
    .from(table)
    .where(sql`${col} ~ ${`^${prefix}-[0-9]+$`}`);
  return `${prefix}-${String((maxRow?.maxSeq ?? 0) + 1).padStart(4, '0')}`;
}

export const crmOpsRepository = {
  async ensureDefaultCatalogueAndReasons() {
    const db = getDb();
    const [svcCount] = await db.select({ count: sql<number>`count(*)::int` }).from(crmServiceCatalogue);
    if ((svcCount?.count ?? 0) === 0) {
      await db
        .insert(crmServiceCatalogue)
        .values(
          DEFAULT_SERVICES.map((s) => ({
            code: s.code,
            name: s.name,
            category: s.category,
            description: s.description || null,
            defaultPriceReference: s.defaultPriceReference != null ? String(s.defaultPriceReference) : null,
            isActive: true,
          })),
        )
        .onConflictDoNothing();
    }

    const [reasonCount] = await db.select({ count: sql<number>`count(*)::int` }).from(crmLostReasons);
    if ((reasonCount?.count ?? 0) === 0) {
      await db.insert(crmLostReasons).values(DEFAULT_LOST_REASONS).onConflictDoNothing();
    }
  },

  async listServiceCatalogue(): Promise<ServiceCatalogueItem[]> {
    await this.ensureDefaultCatalogueAndReasons();
    const db = getDb();
    return db.select().from(crmServiceCatalogue).orderBy(asc(crmServiceCatalogue.name));
  },

  async createServiceCatalogueItem(input: CreateServiceCatalogueInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(crmServiceCatalogue)
      .values({
        code: input.code.toUpperCase(),
        name: input.name,
        category: input.category,
        description: input.description || null,
        defaultPriceReference: input.defaultPriceReference != null ? String(input.defaultPriceReference) : null,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created!;
  },

  async listSiteVisits(
    filters?: { leadId?: string; customerId?: string; status?: string },
    scope?: CrmAccessScope,
  ): Promise<CrmSiteVisitItem[]> {
    const db = getDb();
    const conds: SQL[] = [];
    if (filters?.leadId) conds.push(eq(crmSiteVisits.leadId, filters.leadId));
    if (filters?.customerId) conds.push(eq(crmSiteVisits.customerId, filters.customerId));
    if (filters?.status && filters.status !== 'all') {
      conds.push(eq(crmSiteVisits.status, filters.status as typeof crmSiteVisits.$inferSelect.status));
    }
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(crmSiteVisits.createdBy, scope.userId)];
      if (scope.ownEmployeeId) {
        parts.push(
          eq(crmSiteVisits.assignedEmployeeId, scope.ownEmployeeId),
          eq(crmSiteVisits.supportingEmployeeId, scope.ownEmployeeId),
        );
      }
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        v: crmSiteVisits,
        leadNumber: leads.leadNumber,
        customerName: customers.companyName,
        siteName: sites.siteName,
        empName: employees.fullName,
      })
      .from(crmSiteVisits)
      .leftJoin(leads, eq(crmSiteVisits.leadId, leads.id))
      .leftJoin(customers, eq(crmSiteVisits.customerId, customers.id))
      .leftJoin(sites, eq(crmSiteVisits.siteId, sites.id))
      .leftJoin(employees, eq(crmSiteVisits.assignedEmployeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(crmSiteVisits.visitDate))
      .limit(200);

    return rows.map(({ v, leadNumber, customerName, siteName, empName }) => ({
      id: v.id,
      visitNumber: v.visitNumber,
      leadId: v.leadId,
      leadNumber: leadNumber ?? null,
      enquiryId: v.enquiryId,
      opportunityId: v.opportunityId,
      customerId: v.customerId,
      customerName: customerName ?? null,
      siteId: v.siteId,
      siteName: siteName ?? null,
      visitDate: v.visitDate,
      visitTime: v.visitTime,
      assignedEmployeeId: v.assignedEmployeeId,
      assignedEmployeeName: empName ?? null,
      supportingEmployeeName: null,
      purpose: v.purpose,
      status: v.status,
      buildingInfo: v.buildingInfo,
      elevatorInfo: v.elevatorInfo,
      customerRequirements: v.customerRequirements,
      existingCondition: v.existingCondition,
      technicalObservations: v.technicalObservations,
      requiredWork: v.requiredWork,
      estimatedMaterial: v.estimatedMaterial,
      recommendation: v.recommendation,
      nextAction: v.nextAction,
      remarks: v.remarks,
      createdAt: v.createdAt.toISOString(),
    }));
  },

  async createSiteVisit(input: CreateCrmSiteVisitInput, actorUserId: string) {
    const db = getDb();
    const visitNumber = await nextOpSeq('VIS', crmSiteVisits, crmSiteVisits.visitNumber);
    const [created] = await db
      .insert(crmSiteVisits)
      .values({
        visitNumber,
        leadId: input.leadId || null,
        enquiryId: input.enquiryId || null,
        opportunityId: input.opportunityId || null,
        customerId: input.customerId || null,
        siteId: input.siteId || null,
        visitDate: input.visitDate,
        visitTime: input.visitTime || null,
        assignedEmployeeId: input.assignedEmployeeId || null,
        supportingEmployeeId: input.supportingEmployeeId || null,
        purpose: input.purpose,
        status: input.status,
        buildingInfo: input.buildingInfo || null,
        elevatorInfo: input.elevatorInfo || null,
        customerRequirements: input.customerRequirements || null,
        existingCondition: input.existingCondition || null,
        technicalObservations: input.technicalObservations || null,
        requiredWork: input.requiredWork || null,
        estimatedMaterial: input.estimatedMaterial || null,
        recommendation: input.recommendation || null,
        nextAction: input.nextAction || null,
        photoMediaIds: input.photoMediaIds ?? [],
        remarks: input.remarks || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created!;
  },

  async updateSiteVisit(id: string, input: UpdateCrmSiteVisitInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(crmSiteVisits)
      .set({
        ...(input.visitDate !== undefined ? { visitDate: input.visitDate } : {}),
        ...(input.visitTime !== undefined ? { visitTime: input.visitTime || null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.buildingInfo !== undefined ? { buildingInfo: input.buildingInfo || null } : {}),
        ...(input.elevatorInfo !== undefined ? { elevatorInfo: input.elevatorInfo || null } : {}),
        ...(input.customerRequirements !== undefined ? { customerRequirements: input.customerRequirements || null } : {}),
        ...(input.existingCondition !== undefined ? { existingCondition: input.existingCondition || null } : {}),
        ...(input.technicalObservations !== undefined ? { technicalObservations: input.technicalObservations || null } : {}),
        ...(input.requiredWork !== undefined ? { requiredWork: input.requiredWork || null } : {}),
        ...(input.estimatedMaterial !== undefined ? { estimatedMaterial: input.estimatedMaterial || null } : {}),
        ...(input.recommendation !== undefined ? { recommendation: input.recommendation || null } : {}),
        ...(input.nextAction !== undefined ? { nextAction: input.nextAction || null } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(crmSiteVisits.id, id))
      .returning();
    if (!updated) throw new NotFoundError('CRM Site Visit not found');
    return updated;
  },

  async listCommunications(
    filters?: { leadId?: string; customerId?: string },
    scope?: CrmAccessScope,
  ): Promise<CrmCommunicationItem[]> {
    const db = getDb();
    const conds: SQL[] = [];
    if (filters?.leadId) conds.push(eq(crmCommunications.leadId, filters.leadId));
    if (filters?.customerId) conds.push(eq(crmCommunications.customerId, filters.customerId));
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(crmCommunications.authorUserId, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(crmCommunications.employeeId, scope.ownEmployeeId));
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        c: crmCommunications,
        customerName: customers.companyName,
        leadNumber: leads.leadNumber,
        authorName: users.fullName,
      })
      .from(crmCommunications)
      .leftJoin(customers, eq(crmCommunications.customerId, customers.id))
      .leftJoin(leads, eq(crmCommunications.leadId, leads.id))
      .leftJoin(users, eq(crmCommunications.authorUserId, users.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(desc(crmCommunications.communicationAt))
      .limit(200);

    return rows.map(({ c, customerName, leadNumber, authorName }) => ({
      id: c.id,
      leadId: c.leadId,
      enquiryId: c.enquiryId,
      opportunityId: c.opportunityId,
      customerId: c.customerId,
      customerName: customerName ?? null,
      leadNumber: leadNumber ?? null,
      communicationType: c.communicationType,
      communicationAt: c.communicationAt.toISOString(),
      summary: c.summary,
      outcome: c.outcome,
      nextAction: c.nextAction,
      isInternal: c.isInternal,
      authorName: authorName ?? null,
      remarks: c.remarks,
    }));
  },

  async createCommunication(
    input: CreateCrmCommunicationInput,
    employeeId: string | null,
    actorUserId: string,
  ) {
    const db = getDb();
    const [created] = await db
      .insert(crmCommunications)
      .values({
        leadId: input.leadId || null,
        enquiryId: input.enquiryId || null,
        opportunityId: input.opportunityId || null,
        customerId: input.customerId || null,
        followUpId: input.followUpId || null,
        employeeId,
        communicationType: input.communicationType,
        communicationAt: input.communicationAt ? new Date(input.communicationAt) : new Date(),
        summary: input.summary,
        outcome: input.outcome || null,
        nextAction: input.nextAction || null,
        attachmentMediaId: input.attachmentMediaId || null,
        isInternal: input.isInternal,
        remarks: input.remarks || null,
        authorUserId: actorUserId,
      })
      .returning();
    return created!;
  },

  async listAmcOpportunities(scope?: CrmAccessScope): Promise<AmcOpportunityItem[]> {
    const db = getDb();
    const conds: SQL[] = [];
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(crmAmcOpportunities.createdBy, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(crmAmcOpportunities.assignedEmployeeId, scope.ownEmployeeId));
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        opp: crmAmcOpportunities,
        customerName: customers.companyName,
        siteName: sites.siteName,
        contractNumber: amcContracts.contractNumber,
        empName: employees.fullName,
      })
      .from(crmAmcOpportunities)
      .innerJoin(customers, eq(crmAmcOpportunities.customerId, customers.id))
      .leftJoin(sites, eq(crmAmcOpportunities.siteId, sites.id))
      .leftJoin(amcContracts, eq(crmAmcOpportunities.existingContractId, amcContracts.id))
      .leftJoin(employees, eq(crmAmcOpportunities.assignedEmployeeId, employees.id))
      .where(conds.length > 0 ? and(...conds) : undefined)
      .orderBy(asc(crmAmcOpportunities.currentExpiryDate))
      .limit(200);

    return rows.map(({ opp: o, customerName, siteName, contractNumber, empName }) => ({
      id: o.id,
      opportunityNumber: o.opportunityNumber,
      customerId: o.customerId,
      customerName,
      siteId: o.siteId,
      siteName: siteName ?? null,
      elevatorId: o.elevatorId,
      existingContractNumber: contractNumber ?? null,
      existingProvider: o.existingProvider,
      currentExpiryDate: o.currentExpiryDate,
      proposedAmcType: o.proposedAmcType,
      elevatorsCount: o.elevatorsCount,
      expectedAmount: o.expectedAmount,
      assignedEmployeeName: empName ?? null,
      nextFollowUpDate: o.nextFollowUpDate,
      status: o.status,
      lostReason: o.lostReason,
      notes: o.notes,
      createdAt: o.createdAt.toISOString(),
    }));
  },

  async createAmcOpportunity(input: CreateAmcOpportunityInput, actorUserId: string) {
    const db = getDb();
    const opportunityNumber = await nextOpSeq('AMC-OPP', crmAmcOpportunities, crmAmcOpportunities.opportunityNumber);
    const [created] = await db
      .insert(crmAmcOpportunities)
      .values({
        opportunityNumber,
        customerId: input.customerId,
        siteId: input.siteId || null,
        elevatorId: input.elevatorId || null,
        existingContractId: input.existingContractId || null,
        existingProvider: input.existingProvider || null,
        currentExpiryDate: input.currentExpiryDate || null,
        proposedAmcType: input.proposedAmcType,
        elevatorsCount: input.elevatorsCount,
        expectedAmount: String(input.expectedAmount),
        assignedEmployeeId: input.assignedEmployeeId || null,
        nextFollowUpDate: input.nextFollowUpDate || null,
        status: input.status,
        lostReason: input.lostReason || null,
        notes: input.notes || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created!;
  },

  async updateAmcOpportunity(id: string, input: UpdateAmcOpportunityInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(crmAmcOpportunities)
      .set({
        ...(input.proposedAmcType !== undefined ? { proposedAmcType: input.proposedAmcType } : {}),
        ...(input.expectedAmount !== undefined ? { expectedAmount: String(input.expectedAmount) } : {}),
        ...(input.assignedEmployeeId !== undefined ? { assignedEmployeeId: input.assignedEmployeeId || null } : {}),
        ...(input.nextFollowUpDate !== undefined ? { nextFollowUpDate: input.nextFollowUpDate || null } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.lostReason !== undefined ? { lostReason: input.lostReason || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(crmAmcOpportunities.id, id))
      .returning();
    if (!updated) throw new NotFoundError('AMC opportunity not found');
    return updated;
  },

  async syncUpcomingAmcRenewals(actorUserId: string): Promise<{ syncedCount: number }> {
    const db = getDb();
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    const horizon = new Date(Date.now() + (330 * 60_000 + 60 * 86_400_000)).toISOString().slice(0, 10);

    const contracts = await db
      .select()
      .from(amcContracts)
      .where(
        and(
          eq(amcContracts.status, 'active'),
          isNull(amcContracts.deletedAt),
          sql`${amcContracts.endDate} <= ${horizon}`,
        ),
      );

    let syncedCount = 0;
    for (const c of contracts) {
      const [existing] = await db
        .select({ id: crmAmcOpportunities.id })
        .from(crmAmcOpportunities)
        .where(eq(crmAmcOpportunities.existingContractId, c.id))
        .limit(1);
      if (existing) continue;

      const [elevCount] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(elevators)
        .where(and(eq(elevators.siteId, c.siteId), isNull(elevators.deletedAt)));

      await this.createAmcOpportunity(
        {
          customerId: c.customerId,
          siteId: c.siteId,
          existingContractId: c.id,
          existingProvider: 'Revotek Elevators (Renewal)',
          currentExpiryDate: c.endDate,
          proposedAmcType: c.planType,
          elevatorsCount: Math.max(1, elevCount?.count ?? 1),
          expectedAmount: Number(c.contractValue),
          nextFollowUpDate: today,
          status: 'upcoming_expiry',
          notes: `Auto-detected upcoming renewal for ${c.contractNumber}`,
        },
        actorUserId,
      );
      syncedCount += 1;
    }

    return { syncedCount };
  },
};
