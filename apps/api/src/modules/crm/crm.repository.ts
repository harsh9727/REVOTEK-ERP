import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  PIPELINE_STAGE_PROBABILITY,
  type AssignLeadInput,
  type CreateEnquiryInput,
  type CreateFollowUpInput,
  type CreateLeadInput,
  type CreateLeadSourceInput,
  type CreateOpportunityInput,
  type CrmEnquiryItem,
  type CrmOpportunityItem,
  type FollowUpItem,
  type LeadDetailItem,
  type LeadItem,
  type LeadSourceItem,
  type LeadStage,
  type ListLeadsQuery,
  type PipelineStage,
  type UpdateEnquiryInput,
  type UpdateFollowUpInput,
  type UpdateLeadStageInput,
  type UpdateOpportunityInput,
  type UpdateOpportunityStageInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  commercialDocuments,
  crmActivityLogs,
  crmCommunications,
  crmEnquiries,
  crmOpportunities,
  crmOpportunityHistory,
  crmServiceCatalogue,
  crmSiteVisits,
  customers,
  departments,
  employees,
  leadFollowUps,
  leadSources,
  leads,
  tasks,
  users,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { type CrmAccessScope } from './crm.scope.js';

export function getCrmIstTodayDate(): string {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
}

function normalizePhoneTail(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

async function nextCodeSeq(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0],
  table: typeof leads | typeof crmEnquiries | typeof crmOpportunities,
  col: typeof leads.leadNumber | typeof crmEnquiries.enquiryNumber | typeof crmOpportunities.opportunityNumber,
  prefix: string,
): Promise<string> {
  const [maxRow] = await tx
    .select({
      maxSeq: sql<number>`COALESCE(MAX(NULLIF(regexp_replace(${col}, ${`^${prefix}-`}, ''), '')::int), 0)`,
    })
    .from(table)
    .where(sql`${col} ~ ${`^${prefix}-[0-9]+$`}`);
  return `${prefix}-${String((maxRow?.maxSeq ?? 0) + 1).padStart(4, '0')}`;
}

export const crmRepository = {
  async listLeadSources(): Promise<LeadSourceItem[]> {
    const db = getDb();
    const rows = await db.select().from(leadSources).orderBy(asc(leadSources.name));
    const counts = await db
      .select({ sourceId: leads.sourceId, count: sql<number>`count(*)::int` })
      .from(leads)
      .where(isNull(leads.deletedAt))
      .groupBy(leads.sourceId);
    const map = new Map(counts.map((c) => [c.sourceId, c.count]));
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      isActive: r.isActive,
      leadCount: map.get(r.id) ?? 0,
    }));
  },

  async findLeadSourceByCodeOrName(code: string, name: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(leadSources)
      .where(or(eq(leadSources.code, code), eq(leadSources.name, name)))
      .limit(1);
    return row ?? null;
  },

  async createLeadSource(input: CreateLeadSourceInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(leadSources)
      .values({ ...input, createdBy: actorUserId, updatedBy: actorUserId })
      .returning();
    return created;
  },

  async listLeads(
    query: ListLeadsQuery,
    scope?: CrmAccessScope,
  ): Promise<{ items: LeadItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(leads.deletedAt)];
    if (query.stage !== 'all') conditions.push(eq(leads.stage, query.stage));
    if (query.requirementType && query.requirementType !== 'all') {
      conditions.push(eq(leads.requirementType, query.requirementType));
    }
    if (query.customerType && query.customerType !== 'all') {
      conditions.push(eq(leads.customerType, query.customerType));
    }
    if (query.priority && query.priority !== 'all') {
      conditions.push(eq(leads.priority, query.priority));
    }
    if (query.sourceId) conditions.push(eq(leads.sourceId, query.sourceId));
    if (query.assignedEmployeeId) conditions.push(eq(leads.assignedEmployeeId, query.assignedEmployeeId));
    if (query.leadFrom) conditions.push(gte(leads.leadDate, query.leadFrom));
    if (query.leadTo) conditions.push(lte(leads.leadDate, query.leadTo));
    if (query.closingFrom) conditions.push(gte(leads.expectedClosingDate, query.closingFrom));
    if (query.closingTo) conditions.push(lte(leads.expectedClosingDate, query.closingTo));

    if (scope && !scope.isFullCrmAdmin) {
      const accessParts: SQL[] = [eq(leads.createdBy, scope.userId)];
      if (scope.ownEmployeeId) accessParts.push(eq(leads.assignedEmployeeId, scope.ownEmployeeId));
      if (scope.roleCodes.includes('customer_care')) accessParts.push(isNull(leads.assignedEmployeeId));
      conditions.push(or(...accessParts)!);
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(leads.leadNumber, pattern),
        ilike(leads.leadName, pattern),
        ilike(leads.contactName, pattern),
        ilike(leads.companyName, pattern),
        ilike(leads.phone, pattern),
        ilike(leads.email, pattern),
        ilike(leads.city, pattern),
        ilike(leads.buildingName, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(leads)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        lead: leads,
        sourceName: leadSources.name,
        assignedEmployeeName: employees.fullName,
        departmentName: departments.name,
        serviceName: crmServiceCatalogue.name,
      })
      .from(leads)
      .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
      .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
      .leftJoin(departments, eq(leads.departmentId, departments.id))
      .leftJoin(crmServiceCatalogue, eq(leads.interestedServiceId, crmServiceCatalogue.id))
      .where(whereClause)
      .orderBy(desc(leads.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map(({ lead: r, ...rel }) => ({
        id: r.id,
        leadNumber: r.leadNumber,
        leadDate: r.leadDate,
        leadName: r.leadName,
        contactName: r.contactName,
        companyName: r.companyName,
        email: r.email,
        phone: r.phone,
        alternatePhone: r.alternatePhone,
        whatsappNumber: r.whatsappNumber,
        customerType: r.customerType,
        address: r.address,
        area: r.area,
        city: r.city,
        state: r.state,
        postalCode: r.postalCode,
        buildingName: r.buildingName,
        requirementType: r.requirementType,
        interestedServiceName: rel.serviceName ?? null,
        elevatorCount: r.elevatorCount,
        estimatedValue: r.estimatedValue,
        expectedClosingDate: r.expectedClosingDate,
        sourceId: r.sourceId,
        sourceName: rel.sourceName ?? null,
        assignedEmployeeId: r.assignedEmployeeId,
        assignedEmployeeName: rel.assignedEmployeeName ?? null,
        departmentId: r.departmentId,
        departmentName: rel.departmentName ?? null,
        priority: r.priority,
        stage: r.stage,
        lostReason: r.lostReason,
        nextFollowUpDate: r.nextFollowUpDate,
        convertedCustomerId: r.convertedCustomerId,
        notes: r.notes,
        internalRemarks: r.internalRemarks,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findLeadById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(leads)
      .where(and(eq(leads.id, id), isNull(leads.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findLeadDetailById(id: string): Promise<LeadDetailItem | null> {
    const db = getDb();
    const [row] = await db
      .select({
        lead: leads,
        sourceName: leadSources.name,
        assignedEmployeeName: employees.fullName,
        departmentName: departments.name,
        serviceName: crmServiceCatalogue.name,
      })
      .from(leads)
      .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
      .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
      .leftJoin(departments, eq(leads.departmentId, departments.id))
      .leftJoin(crmServiceCatalogue, eq(leads.interestedServiceId, crmServiceCatalogue.id))
      .where(and(eq(leads.id, id), isNull(leads.deletedAt)))
      .limit(1);

    if (!row) return null;
    const r = row.lead;

    const [enqRows, oppRows, fuRows, visitRows, quoteRows, taskRows, commRows, actRows] =
      await Promise.all([
        this.listEnquiries({ leadId: id }),
        this.listOpportunities({ leadId: id }),
        this.listFollowUps({ leadId: id }),
        db
          .select({
            visit: crmSiteVisits,
            empName: employees.fullName,
            custName: customers.companyName,
          })
          .from(crmSiteVisits)
          .leftJoin(employees, eq(crmSiteVisits.assignedEmployeeId, employees.id))
          .leftJoin(customers, eq(crmSiteVisits.customerId, customers.id))
          .where(eq(crmSiteVisits.leadId, id))
          .orderBy(desc(crmSiteVisits.visitDate)),
        db
          .select({
            id: commercialDocuments.id,
            documentNumber: commercialDocuments.documentNumber,
            issueDate: commercialDocuments.issueDate,
            validUntil: commercialDocuments.validUntil,
            totalAmount: commercialDocuments.totalAmount,
            status: commercialDocuments.status,
          })
          .from(commercialDocuments)
          .where(and(eq(commercialDocuments.leadId, id), isNull(commercialDocuments.deletedAt)))
          .orderBy(desc(commercialDocuments.issueDate)),
        db
          .select({
            id: tasks.id,
            taskNumber: tasks.taskNumber,
            title: tasks.title,
            status: tasks.status,
            dueDate: tasks.dueDate,
          })
          .from(tasks)
          .where(and(eq(tasks.leadId, id), isNull(tasks.deletedAt)))
          .orderBy(desc(tasks.dueDate)),
        db
          .select({
            comm: crmCommunications,
            authorName: users.fullName,
          })
          .from(crmCommunications)
          .leftJoin(users, eq(crmCommunications.authorUserId, users.id))
          .where(eq(crmCommunications.leadId, id))
          .orderBy(desc(crmCommunications.communicationAt)),
        db
          .select({
            id: crmActivityLogs.id,
            action: crmActivityLogs.action,
            actorName: users.fullName,
            remarks: crmActivityLogs.remarks,
            createdAt: crmActivityLogs.createdAt,
          })
          .from(crmActivityLogs)
          .leftJoin(users, eq(crmActivityLogs.actorUserId, users.id))
          .where(and(eq(crmActivityLogs.entityType, 'lead'), eq(crmActivityLogs.entityId, id)))
          .orderBy(desc(crmActivityLogs.createdAt))
          .limit(100),
      ]);

    return {
      id: r.id,
      leadNumber: r.leadNumber,
      leadDate: r.leadDate,
      leadName: r.leadName,
      contactName: r.contactName,
      companyName: r.companyName,
      email: r.email,
      phone: r.phone,
      alternatePhone: r.alternatePhone,
      whatsappNumber: r.whatsappNumber,
      customerType: r.customerType,
      address: r.address,
      area: r.area,
      city: r.city,
      state: r.state,
      postalCode: r.postalCode,
      buildingName: r.buildingName,
      requirementType: r.requirementType,
      interestedServiceName: row.serviceName ?? null,
      elevatorCount: r.elevatorCount,
      estimatedValue: r.estimatedValue,
      expectedClosingDate: r.expectedClosingDate,
      sourceId: r.sourceId,
      sourceName: row.sourceName ?? null,
      assignedEmployeeId: r.assignedEmployeeId,
      assignedEmployeeName: row.assignedEmployeeName ?? null,
      departmentId: r.departmentId,
      departmentName: row.departmentName ?? null,
      priority: r.priority,
      stage: r.stage,
      lostReason: r.lostReason,
      nextFollowUpDate: r.nextFollowUpDate,
      convertedCustomerId: r.convertedCustomerId,
      notes: r.notes,
      internalRemarks: r.internalRemarks,
      createdAt: r.createdAt.toISOString(),
      enquiries: enqRows,
      opportunities: oppRows,
      followUps: fuRows,
      siteVisits: visitRows.map(({ visit: v, empName, custName }) => ({
        id: v.id,
        visitNumber: v.visitNumber,
        leadId: v.leadId,
        leadNumber: r.leadNumber,
        enquiryId: v.enquiryId,
        opportunityId: v.opportunityId,
        customerId: v.customerId,
        customerName: custName ?? null,
        siteId: v.siteId,
        siteName: null,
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
      })),
      quotations: quoteRows,
      tasks: taskRows,
      communications: commRows.map(({ comm: c, authorName }) => ({
        id: c.id,
        leadId: c.leadId,
        enquiryId: c.enquiryId,
        opportunityId: c.opportunityId,
        customerId: c.customerId,
        customerName: null,
        leadNumber: r.leadNumber,
        communicationType: c.communicationType,
        communicationAt: c.communicationAt.toISOString(),
        summary: c.summary,
        outcome: c.outcome,
        nextAction: c.nextAction,
        isInternal: c.isInternal,
        authorName: authorName ?? null,
        remarks: c.remarks,
      })),
      activityHistory: actRows.map((a) => ({
        ...a,
        createdAt: a.createdAt.toISOString(),
      })),
    };
  },

  async findDuplicateOpenLead(
    phone: string,
    buildingName?: string | null,
    email?: string | null,
    companyName?: string | null,
  ) {
    const db = getDb();
    const conds: SQL[] = [eq(leads.phone, phone)];
    const normTail = normalizePhoneTail(phone);
    if (normTail.length >= 7) {
      conds.push(ilike(leads.phone, `%${normTail}`));
    }
    if (email && email.trim()) {
      conds.push(ilike(leads.email, email.trim()));
    }
    if (companyName && companyName.trim()) {
      conds.push(ilike(leads.companyName, companyName.trim()));
    }

    const rows = await db
      .select()
      .from(leads)
      .where(and(or(...conds)!, isNull(leads.deletedAt)));

    return rows.find(
      (r) =>
        !['lost', 'not_interested', 'won'].includes(r.stage) &&
        (!buildingName || (r.buildingName ?? '').toLowerCase() === buildingName.toLowerCase()),
    );
  },

  async createLead(input: CreateLeadInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const leadNumber = await nextCodeSeq(tx, leads, leads.leadNumber, 'LEAD');
      const [created] = await tx
        .insert(leads)
        .values({
          leadNumber,
          leadDate: input.leadDate || getCrmIstTodayDate(),
          leadName: input.leadName || input.companyName || input.contactName,
          contactName: input.contactName,
          companyName: input.companyName || null,
          email: input.email || null,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          whatsappNumber: input.whatsappNumber || null,
          customerType: input.customerType ?? 'commercial_building',
          address: input.address || null,
          area: input.area || null,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          buildingName: input.buildingName || null,
          requirementType: input.requirementType,
          interestedServiceId: input.interestedServiceId || null,
          elevatorCount: input.elevatorCount ?? 1,
          estimatedValue: String(input.estimatedValue ?? 0),
          expectedClosingDate: input.expectedClosingDate || null,
          sourceId: input.sourceId ?? null,
          assignedEmployeeId: input.assignedEmployeeId ?? null,
          departmentId: input.departmentId || null,
          priority: input.priority ?? 'normal',
          stage: input.stage ?? 'new',
          nextFollowUpDate: input.nextFollowUpDate || null,
          notes: input.notes || null,
          internalRemarks: input.internalRemarks || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async assignLead(id: string, input: AssignLeadInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(leads)
      .set({
        assignedEmployeeId: input.assignedEmployeeId,
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(leads.id, id), isNull(leads.deletedAt)))
      .returning();
    return updated ?? null;
  },

  async updateLeadStage(
    id: string,
    stage: LeadStage,
    lostReason: string | null,
    actorUserId: string,
    extras?: Partial<UpdateLeadStageInput>,
  ) {
    const db = getDb();
    const isLost = stage === 'lost' || stage === 'not_interested';
    const [updated] = await db
      .update(leads)
      .set({
        stage,
        lostReason: isLost ? lostReason : null,
        lostReasonCategory: isLost ? extras?.lostReasonCategory ?? null : null,
        competitorName: isLost ? extras?.competitorName || null : null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    return updated ?? null;
  },

  async listEnquiries(filters?: { leadId?: string; customerId?: string; stage?: string }, scope?: CrmAccessScope): Promise<CrmEnquiryItem[]> {
    const db = getDb();
    const conds: SQL[] = [isNull(crmEnquiries.deletedAt)];
    if (filters?.leadId) conds.push(eq(crmEnquiries.leadId, filters.leadId));
    if (filters?.customerId) conds.push(eq(crmEnquiries.customerId, filters.customerId));
    if (filters?.stage && filters.stage !== 'all') {
      conds.push(eq(crmEnquiries.stage, filters.stage as typeof crmEnquiries.$inferSelect.stage));
    }
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(crmEnquiries.createdBy, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(crmEnquiries.assignedEmployeeId, scope.ownEmployeeId));
      if (scope.roleCodes.includes('customer_care')) parts.push(isNull(crmEnquiries.assignedEmployeeId));
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        enq: crmEnquiries,
        leadNumber: leads.leadNumber,
        customerName: customers.companyName,
        assignedEmployeeName: employees.fullName,
      })
      .from(crmEnquiries)
      .leftJoin(leads, eq(crmEnquiries.leadId, leads.id))
      .leftJoin(customers, eq(crmEnquiries.customerId, customers.id))
      .leftJoin(employees, eq(crmEnquiries.assignedEmployeeId, employees.id))
      .where(and(...conds))
      .orderBy(desc(crmEnquiries.createdAt))
      .limit(200);

    return rows.map(({ enq: e, leadNumber, customerName, assignedEmployeeName }) => ({
      id: e.id,
      enquiryNumber: e.enquiryNumber,
      enquiryDate: e.enquiryDate,
      leadId: e.leadId,
      leadNumber: leadNumber ?? null,
      customerId: e.customerId,
      customerName: customerName ?? null,
      contactPerson: e.contactPerson,
      contactPhone: e.contactPhone,
      enquiryType: e.enquiryType,
      buildingType: e.buildingType,
      floorsCount: e.floorsCount,
      elevatorsCount: e.elevatorsCount,
      elevatorCapacityKg: e.elevatorCapacityKg,
      elevatorSpeedMps: e.elevatorSpeedMps,
      siteLocation: e.siteLocation,
      budget: e.budget,
      expectedRequirementDate: e.expectedRequirementDate,
      description: e.description,
      assignedEmployeeId: e.assignedEmployeeId,
      assignedEmployeeName: assignedEmployeeName ?? null,
      priority: e.priority,
      stage: e.stage,
      createdAt: e.createdAt.toISOString(),
    }));
  },

  async createEnquiry(input: CreateEnquiryInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const enquiryNumber = await nextCodeSeq(tx, crmEnquiries, crmEnquiries.enquiryNumber, 'ENQ');
      const [created] = await tx
        .insert(crmEnquiries)
        .values({
          enquiryNumber,
          enquiryDate: input.enquiryDate || getCrmIstTodayDate(),
          leadId: input.leadId || null,
          customerId: input.customerId || null,
          contactPerson: input.contactPerson,
          contactPhone: input.contactPhone || null,
          enquiryType: input.enquiryType,
          interestedServiceId: input.interestedServiceId || null,
          buildingType: input.buildingType,
          floorsCount: input.floorsCount,
          elevatorsCount: input.elevatorsCount,
          elevatorCapacityKg: input.elevatorCapacityKg ?? null,
          elevatorSpeedMps: input.elevatorSpeedMps || null,
          siteLocation: input.siteLocation || null,
          budget: String(input.budget ?? 0),
          expectedRequirementDate: input.expectedRequirementDate || null,
          description: input.description || null,
          assignedEmployeeId: input.assignedEmployeeId || null,
          priority: input.priority,
          stage: input.stage,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created!;
    });
  },

  async updateEnquiry(id: string, input: UpdateEnquiryInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(crmEnquiries)
      .set({
        ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
        ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone || null } : {}),
        ...(input.enquiryType !== undefined ? { enquiryType: input.enquiryType } : {}),
        ...(input.floorsCount !== undefined ? { floorsCount: input.floorsCount } : {}),
        ...(input.elevatorsCount !== undefined ? { elevatorsCount: input.elevatorsCount } : {}),
        ...(input.siteLocation !== undefined ? { siteLocation: input.siteLocation || null } : {}),
        ...(input.budget !== undefined ? { budget: String(input.budget) } : {}),
        ...(input.description !== undefined ? { description: input.description || null } : {}),
        ...(input.assignedEmployeeId !== undefined ? { assignedEmployeeId: input.assignedEmployeeId || null } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.stage !== undefined ? { stage: input.stage } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(crmEnquiries.id, id), isNull(crmEnquiries.deletedAt)))
      .returning();
    if (!updated) throw new NotFoundError('Enquiry not found');
    return updated;
  },

  async listOpportunities(
    filters?: { leadId?: string; customerId?: string; stage?: string },
    scope?: CrmAccessScope,
  ): Promise<CrmOpportunityItem[]> {
    const db = getDb();
    const conds: SQL[] = [isNull(crmOpportunities.deletedAt)];
    if (filters?.leadId) conds.push(eq(crmOpportunities.leadId, filters.leadId));
    if (filters?.customerId) conds.push(eq(crmOpportunities.customerId, filters.customerId));
    if (filters?.stage && filters.stage !== 'all') {
      conds.push(eq(crmOpportunities.stage, filters.stage as PipelineStage));
    }
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(crmOpportunities.createdBy, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(crmOpportunities.assignedEmployeeId, scope.ownEmployeeId));
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        opp: crmOpportunities,
        leadNumber: leads.leadNumber,
        customerName: customers.companyName,
        assignedEmployeeName: employees.fullName,
      })
      .from(crmOpportunities)
      .leftJoin(leads, eq(crmOpportunities.leadId, leads.id))
      .leftJoin(customers, eq(crmOpportunities.customerId, customers.id))
      .leftJoin(employees, eq(crmOpportunities.assignedEmployeeId, employees.id))
      .where(and(...conds))
      .orderBy(desc(crmOpportunities.createdAt))
      .limit(200);

    const nowMs = Date.now();
    return rows.map(({ opp: o, leadNumber, customerName, assignedEmployeeName }) => {
      const val = Number(o.estimatedValue || 0);
      const weighted = (val * o.probabilityPercent) / 100;
      const ageDays = Math.max(0, Math.floor((nowMs - o.createdAt.getTime()) / 86_400_000));
      return {
        id: o.id,
        opportunityNumber: o.opportunityNumber,
        opportunityName: o.opportunityName,
        leadId: o.leadId,
        leadNumber: leadNumber ?? null,
        enquiryId: o.enquiryId,
        customerId: o.customerId,
        customerName: customerName ?? null,
        serviceCategory: o.serviceCategory,
        estimatedValue: o.estimatedValue,
        expectedClosingDate: o.expectedClosingDate,
        assignedEmployeeId: o.assignedEmployeeId,
        assignedEmployeeName: assignedEmployeeName ?? null,
        probabilityPercent: o.probabilityPercent,
        weightedValue: weighted.toFixed(2),
        stage: o.stage,
        competitorInfo: o.competitorInfo,
        lostReason: o.lostReason,
        orderConfirmationRef: o.orderConfirmationRef,
        remarks: o.remarks,
        ageDays,
        createdAt: o.createdAt.toISOString(),
      };
    });
  },

  async createOpportunity(input: CreateOpportunityInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.leadId) {
        const [dup] = await tx
          .select({ id: crmOpportunities.id })
          .from(crmOpportunities)
          .where(
            and(
              eq(crmOpportunities.leadId, input.leadId),
              inArray(crmOpportunities.stage, ['won', 'negotiation', 'quotation_sent']),
              isNull(crmOpportunities.deletedAt),
            ),
          )
          .limit(1);
        if (dup && input.stage === 'won') {
          throw new ConflictError('An active/won opportunity already exists for this lead.');
        }
      }

      const opportunityNumber = await nextCodeSeq(
        tx,
        crmOpportunities,
        crmOpportunities.opportunityNumber,
        'OPP',
      );
      const prob = input.probabilityPercent ?? PIPELINE_STAGE_PROBABILITY[input.stage];

      const [created] = await tx
        .insert(crmOpportunities)
        .values({
          opportunityNumber,
          opportunityName: input.opportunityName,
          leadId: input.leadId || null,
          enquiryId: input.enquiryId || null,
          customerId: input.customerId || null,
          serviceCategory: input.serviceCategory,
          serviceCatalogueId: input.serviceCatalogueId || null,
          estimatedValue: String(input.estimatedValue),
          expectedClosingDate: input.expectedClosingDate || null,
          assignedEmployeeId: input.assignedEmployeeId || null,
          probabilityPercent: prob,
          stage: input.stage,
          competitorInfo: input.competitorInfo || null,
          orderConfirmationRef: input.orderConfirmationRef || null,
          wonAt: input.stage === 'won' ? new Date() : null,
          remarks: input.remarks || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(crmOpportunityHistory).values({
        opportunityId: created!.id,
        fromStage: null,
        toStage: input.stage,
        remarks: 'Opportunity created',
        changedByUserId: actorUserId,
      });

      return created!;
    });
  },

  async updateOpportunity(id: string, input: UpdateOpportunityInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(crmOpportunities)
      .set({
        ...(input.opportunityName !== undefined ? { opportunityName: input.opportunityName } : {}),
        ...(input.estimatedValue !== undefined ? { estimatedValue: String(input.estimatedValue) } : {}),
        ...(input.expectedClosingDate !== undefined ? { expectedClosingDate: input.expectedClosingDate || null } : {}),
        ...(input.assignedEmployeeId !== undefined ? { assignedEmployeeId: input.assignedEmployeeId || null } : {}),
        ...(input.probabilityPercent !== undefined ? { probabilityPercent: input.probabilityPercent } : {}),
        ...(input.competitorInfo !== undefined ? { competitorInfo: input.competitorInfo || null } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(and(eq(crmOpportunities.id, id), isNull(crmOpportunities.deletedAt)))
      .returning();
    if (!updated) throw new NotFoundError('Opportunity not found');
    return updated;
  },

  async updateOpportunityStage(id: string, input: UpdateOpportunityStageInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(crmOpportunities)
        .where(and(eq(crmOpportunities.id, id), isNull(crmOpportunities.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Opportunity not found');

      if (input.stage === 'lost' && (!input.lostReason || input.lostReason.trim().length < 3)) {
        throw new BadRequestError('A lost reason is required when marking an opportunity as lost.');
      }

      if (input.stage === 'won') {
        const [acceptedQuote] = await tx
          .select({ id: commercialDocuments.id })
          .from(commercialDocuments)
          .where(
            and(
              eq(commercialDocuments.opportunityId, id),
              inArray(commercialDocuments.status, ['approved', 'accepted', 'issued', 'paid']),
              isNull(commercialDocuments.deletedAt),
            ),
          )
          .limit(1);

        if (!acceptedQuote && !input.orderConfirmationRef?.trim() && !existing.orderConfirmationRef) {
          throw new BadRequestError(
            'Order Confirmation reference or an approved/accepted Quotation is required before marking an opportunity Won.',
          );
        }
      }

      const [updated] = await tx
        .update(crmOpportunities)
        .set({
          stage: input.stage,
          probabilityPercent: PIPELINE_STAGE_PROBABILITY[input.stage],
          lostReasonCategory: input.stage === 'lost' ? input.lostReasonCategory ?? null : null,
          lostReason: input.stage === 'lost' ? input.lostReason ?? null : null,
          competitorInfo: input.competitorInfo ?? existing.competitorInfo,
          orderConfirmationRef: input.orderConfirmationRef || existing.orderConfirmationRef,
          wonAt: input.stage === 'won' ? new Date() : existing.wonAt,
          lostAt: input.stage === 'lost' ? new Date() : null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(crmOpportunities.id, id))
        .returning();

      await tx.insert(crmOpportunityHistory).values({
        opportunityId: id,
        fromStage: existing.stage,
        toStage: input.stage,
        remarks: input.remarks || input.lostReason || null,
        changedByUserId: actorUserId,
      });

      return updated!;
    });
  },

  async listFollowUps(
    filters?: { leadId?: string; customerId?: string; bucket?: string; status?: string },
    scope?: CrmAccessScope,
  ): Promise<FollowUpItem[]> {
    const db = getDb();
    const conds: SQL[] = [or(isNull(leadFollowUps.leadId), isNull(leads.deletedAt))!];
    if (filters?.leadId) conds.push(eq(leadFollowUps.leadId, filters.leadId));
    if (filters?.customerId) conds.push(eq(leadFollowUps.customerId, filters.customerId));
    if (filters?.status && filters.status !== 'all') {
      conds.push(eq(leadFollowUps.status, filters.status as typeof leadFollowUps.$inferSelect.status));
    }
    if (scope && !scope.isFullCrmAdmin) {
      const parts: SQL[] = [eq(leadFollowUps.createdBy, scope.userId)];
      if (scope.ownEmployeeId) parts.push(eq(leadFollowUps.assignedEmployeeId, scope.ownEmployeeId));
      conds.push(or(...parts)!);
    }

    const rows = await db
      .select({
        fu: leadFollowUps,
        leadNumber: leads.leadNumber,
        leadContactName: leads.contactName,
        customerName: customers.companyName,
        assignedEmployeeName: employees.fullName,
      })
      .from(leadFollowUps)
      .leftJoin(leads, eq(leadFollowUps.leadId, leads.id))
      .leftJoin(customers, eq(leadFollowUps.customerId, customers.id))
      .leftJoin(employees, eq(leadFollowUps.assignedEmployeeId, employees.id))
      .where(and(...conds))
      .orderBy(desc(leadFollowUps.scheduledAt))
      .limit(300);

    const nowMs = Date.now();
    const todayStr = getCrmIstTodayDate();

    return rows
      .map(({ fu: r, leadNumber, leadContactName, customerName, assignedEmployeeName }) => {
        const isoDate = new Date(r.scheduledAt.getTime() + 330 * 60_000).toISOString().slice(0, 10);
        const isOverdue =
          ['scheduled', 'pending', 'rescheduled'].includes(r.status) &&
          r.scheduledAt.getTime() < nowMs &&
          isoDate < todayStr;
        return {
          id: r.id,
          leadId: r.leadId,
          leadNumber: leadNumber ?? null,
          enquiryId: r.enquiryId,
          opportunityId: r.opportunityId,
          customerId: r.customerId,
          customerName: customerName ?? null,
          contactName: leadContactName ?? customerName ?? 'Customer Contact',
          followUpType: r.followUpType,
          communicationMethod: r.communicationMethod,
          scheduledAt: r.scheduledAt.toISOString(),
          completedAt: r.completedAt ? r.completedAt.toISOString() : null,
          discussionSummary: r.discussionSummary,
          customerResponse: r.customerResponse,
          outcome: r.outcome,
          nextFollowUpDate: r.nextFollowUpDate,
          nextFollowUpTime: r.nextFollowUpTime,
          status: r.status,
          isOverdue,
          assignedEmployeeId: r.assignedEmployeeId,
          assignedEmployeeName: assignedEmployeeName ?? null,
          remarks: r.remarks,
        };
      })
      .filter((item) => {
        if (filters?.bucket === 'today') {
          return new Date(new Date(item.scheduledAt).getTime() + 330 * 60_000).toISOString().slice(0, 10) === todayStr;
        }
        if (filters?.bucket === 'overdue') return item.isOverdue;
        if (filters?.bucket === 'upcoming') {
          return (
            ['scheduled', 'pending', 'rescheduled'].includes(item.status) &&
            new Date(new Date(item.scheduledAt).getTime() + 330 * 60_000).toISOString().slice(0, 10) > todayStr
          );
        }
        return true;
      });
  },

  async createFollowUp(input: CreateFollowUpInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [created] = await tx
        .insert(leadFollowUps)
        .values({
          leadId: input.leadId || null,
          enquiryId: input.enquiryId || null,
          opportunityId: input.opportunityId || null,
          customerId: input.customerId || null,
          followUpType: input.followUpType,
          communicationMethod: input.communicationMethod || null,
          scheduledAt: new Date(input.scheduledAt),
          completedAt: input.status === 'completed' ? new Date() : null,
          discussionSummary: input.discussionSummary || null,
          customerResponse: input.customerResponse || null,
          outcome: input.outcome || null,
          nextFollowUpDate: input.nextFollowUpDate || null,
          nextFollowUpTime: input.nextFollowUpTime || null,
          status: input.status ?? 'scheduled',
          remarks: input.remarks || null,
          assignedEmployeeId: input.assignedEmployeeId ?? null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (input.leadId && input.nextFollowUpDate) {
        await tx
          .update(leads)
          .set({ nextFollowUpDate: input.nextFollowUpDate, updatedAt: new Date() })
          .where(eq(leads.id, input.leadId));
      }

      if (input.status === 'completed' && input.nextFollowUpDate) {
        const nextIso = `${input.nextFollowUpDate}T${input.nextFollowUpTime || '10:00'}:00+05:30`;
        await tx.insert(leadFollowUps).values({
          leadId: input.leadId || null,
          enquiryId: input.enquiryId || null,
          opportunityId: input.opportunityId || null,
          customerId: input.customerId || null,
          followUpType: input.followUpType,
          communicationMethod: input.communicationMethod || null,
          scheduledAt: new Date(nextIso),
          status: 'scheduled',
          assignedEmployeeId: input.assignedEmployeeId ?? null,
          remarks: 'Follow-up chained on completion',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return created!;
    });
  },

  async updateFollowUp(id: string, input: UpdateFollowUpInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(leadFollowUps)
        .where(eq(leadFollowUps.id, id))
        .limit(1);
      if (!existing) throw new NotFoundError('Follow-up not found');

      const nextStatus = input.status ?? existing.status;
      const [updated] = await tx
        .update(leadFollowUps)
        .set({
          ...(input.followUpType !== undefined ? { followUpType: input.followUpType } : {}),
          ...(input.scheduledAt !== undefined ? { scheduledAt: new Date(input.scheduledAt) } : {}),
          ...(input.discussionSummary !== undefined ? { discussionSummary: input.discussionSummary || null } : {}),
          ...(input.customerResponse !== undefined ? { customerResponse: input.customerResponse || null } : {}),
          ...(input.outcome !== undefined ? { outcome: input.outcome || null } : {}),
          ...(input.nextFollowUpDate !== undefined ? { nextFollowUpDate: input.nextFollowUpDate || null } : {}),
          ...(input.nextFollowUpTime !== undefined ? { nextFollowUpTime: input.nextFollowUpTime || null } : {}),
          ...(input.remarks !== undefined ? { remarks: input.remarks || null } : {}),
          status: nextStatus,
          completedAt: nextStatus === 'completed' ? existing.completedAt ?? new Date() : existing.completedAt,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(leadFollowUps.id, id))
        .returning();

      // Mandatory Business Rule: chain next follow-up when completing one with nextFollowUpDate
      if (nextStatus === 'completed' && input.nextFollowUpDate) {
        const nextIso = `${input.nextFollowUpDate}T${input.nextFollowUpTime || '10:00'}:00+05:30`;
        await tx.insert(leadFollowUps).values({
          leadId: existing.leadId,
          enquiryId: existing.enquiryId,
          opportunityId: existing.opportunityId,
          customerId: existing.customerId,
          followUpType: input.followUpType ?? existing.followUpType,
          communicationMethod: existing.communicationMethod,
          scheduledAt: new Date(nextIso),
          status: 'scheduled',
          assignedEmployeeId: input.assignedEmployeeId ?? existing.assignedEmployeeId,
          remarks: 'Scheduled upon completing previous follow-up',
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return updated!;
    });
  },
};
