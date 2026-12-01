import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateFollowUpInput,
  CreateLeadInput,
  CreateLeadSourceInput,
  FollowUpItem,
  LeadItem,
  LeadSourceItem,
  LeadStage,
  ListLeadsQuery,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { employees, leadFollowUps, leadSources, leads } from '../../db/schema/index.js';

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

  async listLeads(query: ListLeadsQuery): Promise<{ items: LeadItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(leads.deletedAt)];
    if (query.stage !== 'all') conditions.push(eq(leads.stage, query.stage));
    if (query.requirementType && query.requirementType !== 'all') {
      conditions.push(eq(leads.requirementType, query.requirementType));
    }
    if (query.sourceId) conditions.push(eq(leads.sourceId, query.sourceId));
    if (query.assignedEmployeeId) conditions.push(eq(leads.assignedEmployeeId, query.assignedEmployeeId));
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(leads.leadNumber, pattern),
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
        id: leads.id,
        leadNumber: leads.leadNumber,
        contactName: leads.contactName,
        companyName: leads.companyName,
        email: leads.email,
        phone: leads.phone,
        city: leads.city,
        buildingName: leads.buildingName,
        requirementType: leads.requirementType,
        elevatorCount: leads.elevatorCount,
        estimatedValue: leads.estimatedValue,
        sourceId: leads.sourceId,
        sourceName: leadSources.name,
        assignedEmployeeId: leads.assignedEmployeeId,
        assignedEmployeeName: employees.fullName,
        stage: leads.stage,
        lostReason: leads.lostReason,
        nextFollowUpDate: leads.nextFollowUpDate,
        convertedCustomerId: leads.convertedCustomerId,
        createdAt: leads.createdAt,
      })
      .from(leads)
      .leftJoin(leadSources, eq(leads.sourceId, leadSources.id))
      .leftJoin(employees, eq(leads.assignedEmployeeId, employees.id))
      .where(whereClause)
      .orderBy(desc(leads.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        sourceName: r.sourceName ?? null,
        assignedEmployeeName: r.assignedEmployeeName ?? null,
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

  async findDuplicateOpenLead(phone: string, buildingName?: string | null) {
    const db = getDb();
    const rows = await db
      .select()
      .from(leads)
      .where(and(eq(leads.phone, phone), isNull(leads.deletedAt)));
    return rows.find(
      (r) =>
        r.stage !== 'lost' &&
        r.stage !== 'won' &&
        (!buildingName || (r.buildingName ?? '').toLowerCase() === buildingName.toLowerCase()),
    );
  },

  async createLead(input: CreateLeadInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(leads);
      const leadNumber = `LEAD-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(leads)
        .values({
          leadNumber,
          contactName: input.contactName,
          companyName: input.companyName || null,
          email: input.email || null,
          phone: input.phone,
          city: input.city || null,
          buildingName: input.buildingName || null,
          requirementType: input.requirementType,
          elevatorCount: input.elevatorCount,
          estimatedValue: String(input.estimatedValue),
          sourceId: input.sourceId ?? null,
          assignedEmployeeId: input.assignedEmployeeId ?? null,
          stage: input.stage,
          nextFollowUpDate: input.nextFollowUpDate || null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async updateLeadStage(
    id: string,
    stage: LeadStage,
    lostReason: string | null,
    actorUserId: string,
  ) {
    const db = getDb();
    const [updated] = await db
      .update(leads)
      .set({
        stage,
        lostReason: stage === 'lost' ? lostReason : null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    return updated ?? null;
  },

  async listFollowUps(): Promise<FollowUpItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: leadFollowUps.id,
        leadId: leadFollowUps.leadId,
        leadNumber: leads.leadNumber,
        contactName: leads.contactName,
        followUpType: leadFollowUps.followUpType,
        scheduledAt: leadFollowUps.scheduledAt,
        completedAt: leadFollowUps.completedAt,
        outcome: leadFollowUps.outcome,
        status: leadFollowUps.status,
        assignedEmployeeName: employees.fullName,
      })
      .from(leadFollowUps)
      .innerJoin(leads, eq(leadFollowUps.leadId, leads.id))
      .leftJoin(employees, eq(leadFollowUps.assignedEmployeeId, employees.id))
      .orderBy(desc(leadFollowUps.scheduledAt));

    return rows.map((r) => ({
      ...r,
      assignedEmployeeName: r.assignedEmployeeName ?? null,
      scheduledAt: r.scheduledAt.toISOString(),
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
    }));
  },

  async createFollowUp(input: CreateFollowUpInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(leadFollowUps)
      .values({
        leadId: input.leadId,
        followUpType: input.followUpType,
        scheduledAt: new Date(input.scheduledAt),
        completedAt: input.status === 'completed' ? new Date() : null,
        outcome: input.outcome || null,
        status: input.status,
        assignedEmployeeId: input.assignedEmployeeId ?? null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },
};
