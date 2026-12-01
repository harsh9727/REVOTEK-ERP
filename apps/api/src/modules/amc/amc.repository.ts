import { and, asc, desc, eq, gte, ilike, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  AmcContractItem,
  AmcVisitFrequency,
  AmcVisitItem,
  CreateAmcContractInput,
  ListAmcContractsQuery,
  RenewAmcContractInput,
  UpdateAmcVisitInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContractElevators,
  amcContracts,
  amcVisits,
  customers,
  elevators,
  employees,
  sites,
} from '../../db/schema/index.js';

export function generateAmcVisitDates(
  startDate: string,
  endDate: string,
  frequency: AmcVisitFrequency,
): string[] {
  const stepMonths = frequency === 'monthly' ? 1 : frequency === 'bi_monthly' ? 2 : 3;
  const dates: string[] = [];
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  const cursor = new Date(start);
  while (cursor <= end && dates.length < 60) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCMonth(cursor.getUTCMonth() + stepMonths);
  }
  return dates;
}

export const amcRepository = {
  async listContracts(
    query: ListAmcContractsQuery,
  ): Promise<{ items: AmcContractItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const conditions: SQL[] = [isNull(amcContracts.deletedAt)];

    if (query.filter === 'active') {
      conditions.push(eq(amcContracts.status, 'active'), gte(amcContracts.endDate, todayStr));
    } else if (query.filter === 'expiring') {
      conditions.push(
        eq(amcContracts.status, 'active'),
        gte(amcContracts.endDate, todayStr),
        lte(amcContracts.endDate, in30Days),
      );
    } else if (query.filter === 'expired') {
      conditions.push(
        sql`(${amcContracts.status} = 'expired' OR (${amcContracts.status} = 'active' AND ${amcContracts.endDate} < ${todayStr}))`,
      );
    }

    if (query.planType && query.planType !== 'all') {
      conditions.push(eq(amcContracts.planType, query.planType));
    }
    if (query.billingFrequency && query.billingFrequency !== 'all') {
      conditions.push(eq(amcContracts.billingFrequency, query.billingFrequency));
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(amcContracts.contractNumber, pattern),
        ilike(customers.companyName, pattern),
        ilike(sites.siteName, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        id: amcContracts.id,
        contractNumber: amcContracts.contractNumber,
        customerId: amcContracts.customerId,
        customerName: customers.companyName,
        siteId: amcContracts.siteId,
        siteName: sites.siteName,
        planType: amcContracts.planType,
        billingFrequency: amcContracts.billingFrequency,
        visitFrequency: amcContracts.visitFrequency,
        startDate: amcContracts.startDate,
        endDate: amcContracts.endDate,
        contractValue: amcContracts.contractValue,
        status: amcContracts.status,
        createdAt: amcContracts.createdAt,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .where(whereClause)
      .orderBy(asc(amcContracts.endDate))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const elevCounts = await db
      .select({
        amcContractId: amcContractElevators.amcContractId,
        count: sql<number>`count(*)::int`,
      })
      .from(amcContractElevators)
      .groupBy(amcContractElevators.amcContractId);
    const elevMap = new Map(elevCounts.map((e) => [e.amcContractId, e.count]));

    const todayMs = Date.parse(todayStr);

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        elevatorCount: elevMap.get(r.id) ?? 0,
        daysRemaining: Math.ceil((Date.parse(r.endDate) - todayMs) / 86_400_000),
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findContractById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(amcContracts)
      .where(and(eq(amcContracts.id, id), isNull(amcContracts.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createContractWithVisitsTransaction(
    input: CreateAmcContractInput & { renewedFromContractId?: string | null },
    actorUserId: string,
  ): Promise<string> {
    const db = getDb();
    const visitDates = generateAmcVisitDates(input.startDate, input.endDate, input.visitFrequency);

    return db.transaction(async (tx) => {
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(amcContracts);
      const contractNumber = `AMC-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(amcContracts)
        .values({
          contractNumber,
          customerId: input.customerId,
          siteId: input.siteId,
          planType: input.planType,
          billingFrequency: input.billingFrequency,
          visitFrequency: input.visitFrequency,
          startDate: input.startDate,
          endDate: input.endDate,
          contractValue: String(input.contractValue),
          status: 'active',
          renewedFromContractId: input.renewedFromContractId ?? null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: amcContracts.id });

      if (!created) throw new Error('Failed to create AMC contract');

      await tx.insert(amcContractElevators).values(
        input.elevatorIds.map((elevatorId) => ({
          amcContractId: created.id,
          elevatorId,
        })),
      );

      if (visitDates.length > 0) {
        await tx.insert(amcVisits).values(
          visitDates.map((scheduledDate) => ({
            amcContractId: created.id,
            elevatorId: input.elevatorIds[0] ?? null,
            scheduledDate,
            status: 'scheduled' as const,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })),
        );
      }

      if (input.renewedFromContractId) {
        await tx
          .update(amcContracts)
          .set({ status: 'renewed', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(amcContracts.id, input.renewedFromContractId));
      }

      return created.id;
    });
  },

  async getContractElevatorIds(contractId: string): Promise<string[]> {
    const db = getDb();
    const rows = await db
      .select({ elevatorId: amcContractElevators.elevatorId })
      .from(amcContractElevators)
      .where(eq(amcContractElevators.amcContractId, contractId));
    return rows.map((r) => r.elevatorId);
  },

  async listVisits(): Promise<AmcVisitItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: amcVisits.id,
        amcContractId: amcVisits.amcContractId,
        contractNumber: amcContracts.contractNumber,
        siteName: sites.siteName,
        elevatorId: amcVisits.elevatorId,
        elevatorCode: elevators.elevatorCode,
        scheduledDate: amcVisits.scheduledDate,
        completedDate: amcVisits.completedDate,
        assignedEmployeeName: employees.fullName,
        status: amcVisits.status,
        remarks: amcVisits.remarks,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(elevators, eq(amcVisits.elevatorId, elevators.id))
      .leftJoin(employees, eq(amcVisits.assignedEmployeeId, employees.id))
      .orderBy(asc(amcVisits.scheduledDate), desc(amcVisits.createdAt));

    return rows.map((r) => ({
      ...r,
      elevatorCode: r.elevatorCode ?? null,
      assignedEmployeeName: r.assignedEmployeeName ?? null,
    }));
  },

  async updateVisit(visitId: string, input: UpdateAmcVisitInput, actorUserId: string) {
    const db = getDb();
    const [updated] = await db
      .update(amcVisits)
      .set({
        status: input.status,
        completedDate:
          input.status === 'completed'
            ? input.completedDate || new Date().toISOString().slice(0, 10)
            : input.completedDate || null,
        assignedEmployeeId: input.assignedEmployeeId ?? null,
        remarks: input.remarks || null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(amcVisits.id, visitId))
      .returning();
    return updated ?? null;
  },

  async renewContract(
    oldContractId: string,
    input: RenewAmcContractInput,
    actorUserId: string,
  ) {
    const existing = await this.findContractById(oldContractId);
    if (!existing) return null;
    const elevatorIds = await this.getContractElevatorIds(oldContractId);
    const newId = await this.createContractWithVisitsTransaction(
      {
        customerId: existing.customerId,
        siteId: existing.siteId,
        planType: existing.planType,
        billingFrequency: existing.billingFrequency,
        visitFrequency: existing.visitFrequency,
        startDate: input.startDate,
        endDate: input.endDate,
        contractValue: input.contractValue,
        elevatorIds,
        notes: input.notes,
        renewedFromContractId: oldContractId,
      },
      actorUserId,
    );
    return newId;
  },
};
