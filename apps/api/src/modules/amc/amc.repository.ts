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
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  AmcContractItem,
  AmcVisitItem,
  AmcVisitStatus,
  AssignAmcVisitInput,
  CreateAmcContractInput,
  GenerateAmcVisitsInput,
  ListAmcContractsQuery,
  ListAmcVisitsQuery,
  RenewAmcContractInput,
  UpdateAmcVisitInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContractElevators,
  amcContracts,
  amcContractStatusHistory,
  amcBillingSchedules,
  amcPackages,
  amcRenewalFollowups,
  amcVisits,
  crmAmcOpportunities,
  customers,
  elevators,
  elevatorServiceHistory,
  employees,
  holidays,
  sites,
  taskAssignments,
  taskChecklistItems,
  taskChecklists,
  taskChecklistTemplateItems,
  taskSchedules,
  taskStatusHistory,
  tasks,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { generateNextTaskNumber } from '../tasks/tasks.repository.js';
import { getAmcSettings } from './amc-seed.helper.js';
import type { AmcAccessScope } from './amc.scope.js';
import {
  buildBillingMilestonesPlan,
  buildMultiElevatorVisitPlan,
  calculateAmcPricing,
  generateAmcVisitDates,
} from './amc.utils.js';

export { generateAmcVisitDates };

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export async function generateNextAmcContractNumber(tx: DbTx): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(71001)`);
  const year = new Date().getUTCFullYear();
  const rows = await tx
    .select({ contractNumber: amcContracts.contractNumber })
    .from(amcContracts)
    .orderBy(desc(amcContracts.createdAt))
    .limit(50);

  let maxSeq = 0;
  for (const row of rows) {
    const match = /(\d+)$/.exec(row.contractNumber);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(amcContracts);
  const next = Math.max(maxSeq, countRow?.count ?? 0) + 1;
  return `AMC-${year}-${String(next).padStart(4, '0')}`;
}

export async function generateNextAmcVisitNumbers(tx: DbTx, count: number): Promise<string[]> {
  if (count <= 0) return [];
  await tx.execute(sql`SELECT pg_advisory_xact_lock(71002)`);
  const year = new Date().getUTCFullYear();
  const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(amcVisits);
  const rows = await tx
    .select({ visitNumber: amcVisits.visitNumber })
    .from(amcVisits)
    .where(sql`${amcVisits.visitNumber} IS NOT NULL`)
    .orderBy(desc(amcVisits.createdAt))
    .limit(50);

  let maxSeq = 0;
  for (const r of rows) {
    const m = r.visitNumber ? /(\d+)$/.exec(r.visitNumber) : null;
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const startSeq = Math.max(maxSeq, countRow?.count ?? 0) + 1;
  return Array.from({ length: count }, (_, idx) => `AMCV-${year}-${String(startSeq + idx).padStart(4, '0')}`);
}

export async function validateCustomerSiteAndElevators(
  tx: DbTx,
  customerId: string,
  siteId: string,
  elevatorIds: string[],
): Promise<{
  uniqueElevatorIds: string[];
  siteRow: { id: string; customerId: string; siteName: string; address: string; buildingName: string | null };
}> {
  const uniqueElevatorIds = Array.from(new Set(elevatorIds));
  if (uniqueElevatorIds.length === 0) {
    throw new BadRequestError('At least one elevator must be linked to the AMC contract');
  }

  const [customer] = await tx
    .select({ id: customers.id, isArchived: customers.isArchived })
    .from(customers)
    .where(and(eq(customers.id, customerId), isNull(customers.deletedAt)))
    .limit(1);
  if (!customer || customer.isArchived) {
    throw new NotFoundError('Customer not found or archived');
  }

  const [siteRow] = await tx
    .select({
      id: sites.id,
      customerId: sites.customerId,
      siteName: sites.siteName,
      address: sites.address,
      buildingName: sites.buildingName,
      isArchived: sites.isArchived,
    })
    .from(sites)
    .where(and(eq(sites.id, siteId), isNull(sites.deletedAt)))
    .limit(1);
  if (!siteRow || siteRow.isArchived) {
    throw new NotFoundError('Site not found or archived');
  }
  if (siteRow.customerId !== customerId) {
    throw new BadRequestError('Selected site does not belong to the chosen customer');
  }

  const elevatorRows = await tx
    .select({
      id: elevators.id,
      siteId: elevators.siteId,
      elevatorCode: elevators.elevatorCode,
      status: elevators.status,
    })
    .from(elevators)
    .where(and(inArray(elevators.id, uniqueElevatorIds), isNull(elevators.deletedAt)));

  if (elevatorRows.length !== uniqueElevatorIds.length) {
    throw new BadRequestError('One or more selected elevators were not found');
  }

  for (const lift of elevatorRows) {
    if (lift.siteId !== siteId) {
      throw new BadRequestError(
        `Elevator ${lift.elevatorCode} does not belong to the selected customer site`,
      );
    }
    if (lift.status === 'decommissioned') {
      throw new BadRequestError(`Decommissioned elevator ${lift.elevatorCode} cannot be covered by AMC`);
    }
  }

  return { uniqueElevatorIds, siteRow };
}

export async function getHolidayDateSet(tx: DbTx, startDate: string, endDate: string): Promise<Set<string>> {
  const rows = await tx
    .select({ holidayDate: holidays.holidayDate })
    .from(holidays)
    .where(and(gte(holidays.holidayDate, startDate), lte(holidays.holidayDate, endDate)));
  return new Set(rows.map((r) => r.holidayDate));
}

function buildContractScopeCondition(scope?: AmcAccessScope): SQL | null {
  if (!scope || scope.isFullAmcAccess) return null;
  if (!scope.ownEmployeeId) {
    return eq(amcContracts.createdBy, scope.userId);
  }
  const empId = scope.ownEmployeeId;
  return or(
    eq(amcContracts.createdBy, scope.userId),
    eq(amcContracts.technicianEmployeeId, empId),
    eq(amcContracts.backupTechnicianEmployeeId, empId),
    eq(amcContracts.salesOwnerId, empId),
    sql`EXISTS (SELECT 1 FROM amc_visits av WHERE av.amc_contract_id = ${amcContracts.id} AND av.assigned_employee_id = ${empId})`,
  )!;
}

export const amcRepository = {
  async listContracts(
    query: ListAmcContractsQuery,
    scope?: AmcAccessScope,
  ): Promise<{ items: AmcContractItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const in60Days = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
    const in90Days = new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
    const conditions: SQL[] = [isNull(amcContracts.deletedAt)];

    const scopeCond = buildContractScopeCondition(scope);
    if (scopeCond) conditions.push(scopeCond);

    if (query.filter === 'active') {
      conditions.push(eq(amcContracts.status, 'active'), gte(amcContracts.endDate, todayStr));
    } else if (query.filter === 'expiring' || query.filter === 'expiring_30') {
      conditions.push(
        eq(amcContracts.status, 'active'),
        gte(amcContracts.endDate, todayStr),
        lte(amcContracts.endDate, in30Days),
      );
    } else if (query.filter === 'expiring_60') {
      conditions.push(
        eq(amcContracts.status, 'active'),
        gte(amcContracts.endDate, todayStr),
        lte(amcContracts.endDate, in60Days),
      );
    } else if (query.filter === 'expiring_90') {
      conditions.push(
        eq(amcContracts.status, 'active'),
        gte(amcContracts.endDate, todayStr),
        lte(amcContracts.endDate, in90Days),
      );
    } else if (query.filter === 'expired') {
      conditions.push(
        sql`(${amcContracts.status} = 'expired' OR (${amcContracts.status} = 'active' AND ${amcContracts.endDate} < ${todayStr}))`,
      );
    } else if (query.filter === 'draft') {
      conditions.push(inArray(amcContracts.status, ['draft', 'pending_approval']));
    } else if (query.filter === 'on_hold') {
      conditions.push(eq(amcContracts.status, 'on_hold'));
    } else if (query.filter === 'renewed') {
      conditions.push(eq(amcContracts.status, 'renewed'));
    }

    if (query.status && query.status !== 'all') {
      conditions.push(eq(amcContracts.status, query.status));
    }
    if (query.planType && query.planType !== 'all') {
      conditions.push(eq(amcContracts.planType, query.planType));
    }
    if (query.billingFrequency && query.billingFrequency !== 'all') {
      conditions.push(eq(amcContracts.billingFrequency, query.billingFrequency));
    }
    if (query.customerId) conditions.push(eq(amcContracts.customerId, query.customerId));
    if (query.siteId) conditions.push(eq(amcContracts.siteId, query.siteId));
    if (query.technicianEmployeeId) {
      conditions.push(
        or(
          eq(amcContracts.technicianEmployeeId, query.technicianEmployeeId),
          eq(amcContracts.backupTechnicianEmployeeId, query.technicianEmployeeId),
        )!,
      );
    }
    if (query.salesOwnerId) conditions.push(eq(amcContracts.salesOwnerId, query.salesOwnerId));
    if (query.expiringWithinDays) {
      const target = new Date(Date.now() + query.expiringWithinDays * 86_400_000)
        .toISOString()
        .slice(0, 10);
      conditions.push(
        eq(amcContracts.status, 'active'),
        gte(amcContracts.endDate, todayStr),
        lte(amcContracts.endDate, target),
      );
    }
    if (query.startFrom) conditions.push(gte(amcContracts.startDate, query.startFrom));
    if (query.startTo) conditions.push(lte(amcContracts.startDate, query.startTo));
    if (query.endFrom) conditions.push(gte(amcContracts.endDate, query.endFrom));
    if (query.endTo) conditions.push(lte(amcContracts.endDate, query.endTo));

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
        contractType: amcContracts.contractType,
        customerId: amcContracts.customerId,
        customerName: customers.companyName,
        siteId: amcContracts.siteId,
        siteName: sites.siteName,
        buildingId: amcContracts.buildingId,
        buildingName: sites.buildingName,
        packageId: amcContracts.packageId,
        planType: amcContracts.planType,
        billingFrequency: amcContracts.billingFrequency,
        visitFrequency: amcContracts.visitFrequency,
        startDate: amcContracts.startDate,
        endDate: amcContracts.endDate,
        baseAmount: amcContracts.baseAmount,
        discountType: amcContracts.discountType,
        discountValue: amcContracts.discountValue,
        taxRatePercent: amcContracts.taxRatePercent,
        taxAmount: amcContracts.taxAmount,
        isInterstateGst: amcContracts.isInterstateGst,
        contractValue: amcContracts.contractValue,
        status: amcContracts.status,
        technicianEmployeeId: amcContracts.technicianEmployeeId,
        backupTechnicianEmployeeId: amcContracts.backupTechnicianEmployeeId,
        salesOwnerId: amcContracts.salesOwnerId,
        sparePartsIncluded: amcContracts.sparePartsIncluded,
        emergencyCalloutIncluded: amcContracts.emergencyCalloutIncluded,
        includedCalloutsCount: amcContracts.includedCalloutsCount,
        responseSlaHours: amcContracts.responseSlaHours,
        resolutionSlaHours: amcContracts.resolutionSlaHours,
        autoRenewal: amcContracts.autoRenewal,
        previousContractId: amcContracts.renewedFromContractId,
        notes: amcContracts.notes,
        createdAt: amcContracts.createdAt,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .where(whereClause)
      .orderBy(asc(amcContracts.endDate), desc(amcContracts.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const contractIds = rows.map((r) => r.id);
    const [elevRows, empRows, visitStats, pkgRows] = await Promise.all([
      db
        .select({
          amcContractId: amcContractElevators.amcContractId,
          elevatorName: elevators.elevatorName,
        })
        .from(amcContractElevators)
        .innerJoin(elevators, eq(amcContractElevators.elevatorId, elevators.id))
        .where(inArray(amcContractElevators.amcContractId, contractIds)),
      db.select({ id: employees.id, fullName: employees.fullName }).from(employees),
      db
        .select({
          amcContractId: amcVisits.amcContractId,
          total: sql<number>`count(*)::int`,
          completed: sql<number>`count(*) FILTER (WHERE ${amcVisits.status} IN ('completed', 'verified'))::int`,
        })
        .from(amcVisits)
        .where(inArray(amcVisits.amcContractId, contractIds))
        .groupBy(amcVisits.amcContractId),
      db.select({ id: amcPackages.id, name: amcPackages.name }).from(amcPackages),
    ]);

    const elevNamesMap = new Map<string, string[]>();
    for (const e of elevRows) {
      const list = elevNamesMap.get(e.amcContractId) ?? [];
      list.push(e.elevatorName);
      elevNamesMap.set(e.amcContractId, list);
    }
    const empMap = new Map(empRows.map((e) => [e.id, e.fullName]));
    const visitMap = new Map(visitStats.map((v) => [v.amcContractId, v]));
    const pkgMap = new Map(pkgRows.map((p) => [p.id, p.name]));
    const todayMs = Date.parse(todayStr);

    return {
      totalItems,
      items: rows.map((r) => {
        const names = elevNamesMap.get(r.id) ?? [];
        const vStat = visitMap.get(r.id);
        return {
          ...r,
          packageName: r.packageId ? pkgMap.get(r.packageId) ?? null : null,
          elevatorCount: names.length,
          elevatorNames: names,
          daysRemaining: Math.ceil((Date.parse(r.endDate) - todayMs) / 86_400_000),
          technicianName: r.technicianEmployeeId ? empMap.get(r.technicianEmployeeId) ?? null : null,
          backupTechnicianName: r.backupTechnicianEmployeeId
            ? empMap.get(r.backupTechnicianEmployeeId) ?? null
            : null,
          salesOwnerName: r.salesOwnerId ? empMap.get(r.salesOwnerId) ?? null : null,
          totalVisitsScheduled: vStat?.total ?? 0,
          totalVisitsCompleted: vStat?.completed ?? 0,
          previousContractNumber: null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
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
    input: Partial<CreateAmcContractInput> &
      Pick<
        CreateAmcContractInput,
        'customerId' | 'siteId' | 'planType' | 'billingFrequency' | 'visitFrequency' | 'startDate' | 'endDate' | 'elevatorIds'
      > & { renewedFromContractId?: string | null },
    actorUserId: string,
  ): Promise<string> {
    const db = getDb();
    const settings = await getAmcSettings();

    return db.transaction(async (tx) => {
      const { uniqueElevatorIds } = await validateCustomerSiteAndElevators(
        tx,
        input.customerId,
        input.siteId,
        input.elevatorIds,
      );

      const pricing = calculateAmcPricing({
        baseAmount: input.baseAmount,
        discountType: input.discountType ?? 'none',
        discountValue: input.discountValue ?? 0,
        taxRatePercent: input.taxRatePercent ?? settings.defaultTaxRatePercent,
        contractValue: input.contractValue,
      });

      const contractNumber = await generateNextAmcContractNumber(tx);
      const initialStatus = input.status ?? 'active';
      const sparePartsIncluded =
        input.sparePartsIncluded ?? (input.planType === 'comprehensive' || input.planType === 'semi_comprehensive');

      const [created] = await tx
        .insert(amcContracts)
        .values({
          contractNumber,
          contractType: input.renewedFromContractId ? 'renewal' : input.contractType ?? 'new',
          customerId: input.customerId,
          siteId: input.siteId,
          buildingId: input.buildingId || null,
          packageId: input.packageId || null,
          planType: input.planType,
          billingFrequency: input.billingFrequency,
          visitFrequency: input.visitFrequency,
          customVisitIntervalDays: input.customVisitIntervalDays ?? null,
          startDate: input.startDate,
          endDate: input.endDate,
          baseAmount: pricing.baseAmount.toFixed(2),
          discountType: input.discountType ?? 'none',
          discountValue: pricing.discountAmount.toFixed(2),
          taxRatePercent: pricing.taxRatePercent.toFixed(2),
          taxAmount: pricing.taxAmount.toFixed(2),
          isInterstateGst: input.isInterstateGst ?? false,
          contractValue: pricing.contractValue.toFixed(2),
          status: initialStatus,
          technicianEmployeeId: input.technicianEmployeeId || null,
          backupTechnicianEmployeeId: input.backupTechnicianEmployeeId || null,
          salesOwnerId: input.salesOwnerId || null,
          supervisorEmployeeId: input.supervisorEmployeeId || null,
          sparePartsIncluded,
          emergencyCalloutIncluded: input.emergencyCalloutIncluded ?? true,
          includedCalloutsCount: input.includedCalloutsCount ?? 0,
          responseSlaHours: input.responseSlaHours ?? settings.defaultResponseSlaHours,
          resolutionSlaHours: input.resolutionSlaHours ?? settings.defaultResolutionSlaHours,
          preferredVisitDay: input.preferredVisitDay ?? null,
          scheduleMode: input.scheduleMode ?? settings.defaultScheduleMode,
          autoRenewal: input.autoRenewal ?? false,
          checklistTemplateId: input.checklistTemplateId || null,
          sourceEstimateId: input.sourceEstimateId || null,
          sourceAmcOpportunityId: input.sourceAmcOpportunityId || null,
          signedDocumentMediaId: input.signedDocumentMediaId || null,
          coverageScope: input.coverageScope || null,
          exclusions: input.exclusions || null,
          paymentTerms: input.paymentTerms || null,
          slaNotes: input.slaNotes || null,
          renewedFromContractId: input.renewedFromContractId ?? null,
          approvedByUserId: initialStatus === 'active' ? actorUserId : null,
          approvedAt: initialStatus === 'active' ? new Date() : null,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: amcContracts.id });

      if (!created) throw new Error('Failed to create AMC contract');

      const allocatedPerLift = round2(pricing.contractValue / uniqueElevatorIds.length);
      await tx.insert(amcContractElevators).values(
        uniqueElevatorIds.map((elevatorId) => ({
          amcContractId: created.id,
          elevatorId,
          allocatedValue: allocatedPerLift.toFixed(2),
        })),
      );

      await tx.insert(amcContractStatusHistory).values({
        amcContractId: created.id,
        fromStatus: null,
        toStatus: initialStatus,
        reason: input.renewedFromContractId
          ? 'Created as renewal of existing AMC contract'
          : 'Initial AMC contract creation',
        effectiveDate: input.startDate,
        changedByUserId: actorUserId,
      });

      const shouldGenerateVisits =
        input.autoGenerateVisits !== false && initialStatus === 'active';

      if (shouldGenerateVisits) {
        const holidayDates = settings.skipCompanyHolidaysOnSchedule
          ? await getHolidayDateSet(tx, input.startDate, input.endDate)
          : undefined;
        const visitDates = generateAmcVisitDates({
          startDate: input.startDate,
          endDate: input.endDate,
          visitFrequency: input.visitFrequency,
          customVisitIntervalDays: input.customVisitIntervalDays,
          preferredVisitDay: input.preferredVisitDay,
          skipSundays: settings.skipSundaysOnSchedule,
          skipHolidays: settings.skipCompanyHolidaysOnSchedule,
          holidayDates,
        });
        const planned = buildMultiElevatorVisitPlan({
          contractNumber,
          elevatorIds: uniqueElevatorIds,
          visitDates,
          visitType: 'preventive_maintenance',
        });
        if (planned.length > 0) {
          const visitNumbers = await generateNextAmcVisitNumbers(tx, planned.length);
          const visitStatus: AmcVisitStatus = input.technicianEmployeeId ? 'assigned' : 'scheduled';
          await tx
            .insert(amcVisits)
            .values(
              planned.map((p, idx) => ({
                visitNumber: visitNumbers[idx]!,
                visitGroupCode: p.visitGroupCode,
                amcContractId: created.id,
                elevatorId: p.elevatorId,
                visitType: p.visitType,
                scheduledDate: p.scheduledDate,
                assignedEmployeeId: input.technicianEmployeeId || null,
                status: visitStatus,
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })),
            )
            .onConflictDoNothing();
        }
      }

      if (input.autoGenerateBilling !== false && pricing.taxableAmount > 0) {
        const milestones = buildBillingMilestonesPlan({
          startDate: input.startDate,
          endDate: input.endDate,
          billingFrequency: input.billingFrequency,
          taxableAmount: pricing.taxableAmount,
          taxRatePercent: pricing.taxRatePercent,
        });
        if (milestones.length > 0) {
          await tx.insert(amcBillingSchedules).values(
            milestones.map((m) => ({
              amcContractId: created.id,
              milestoneNumber: m.milestoneNumber,
              milestoneLabel: m.milestoneLabel,
              dueDate: m.dueDate,
              amountBeforeTax: m.amountBeforeTax.toFixed(2),
              taxRatePercent: m.taxRatePercent.toFixed(2),
              taxAmount: m.taxAmount.toFixed(2),
              totalAmount: m.totalAmount.toFixed(2),
              status: 'pending' as const,
              createdBy: actorUserId,
              updatedBy: actorUserId,
            })),
          );
        }
      }

      if (input.renewedFromContractId) {
        await tx
          .update(amcContracts)
          .set({ status: 'renewed', updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(amcContracts.id, input.renewedFromContractId));

        await tx.insert(amcContractStatusHistory).values({
          amcContractId: input.renewedFromContractId,
          fromStatus: 'active',
          toStatus: 'renewed',
          reason: `Renewed via contract ${contractNumber}`,
          effectiveDate: input.startDate,
          changedByUserId: actorUserId,
        });

        await tx
          .insert(amcRenewalFollowups)
          .values({
            amcContractId: input.renewedFromContractId,
            status: 'won',
            proposedValue: pricing.contractValue.toFixed(2),
            notes: `Renewed into ${contractNumber}`,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .onConflictDoUpdate({
            target: amcRenewalFollowups.amcContractId,
            set: {
              status: 'won',
              notes: `Renewed into ${contractNumber}`,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            },
          });

        await tx
          .update(crmAmcOpportunities)
          .set({
            status: 'renewed',
            renewedContractId: created.id,
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(crmAmcOpportunities.existingContractId, input.renewedFromContractId));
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

  async listVisits(
    query?: Partial<ListAmcVisitsQuery>,
    scope?: AmcAccessScope,
  ): Promise<{ items: AmcVisitItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 50;
    const conditions: SQL[] = [isNull(amcContracts.deletedAt)];

    if (scope && !scope.isFullAmcAccess) {
      if (!scope.ownEmployeeId) {
        conditions.push(eq(amcContracts.createdBy, scope.userId));
      } else {
        conditions.push(
          or(
            eq(amcVisits.assignedEmployeeId, scope.ownEmployeeId),
            eq(amcContracts.technicianEmployeeId, scope.ownEmployeeId),
            eq(amcContracts.backupTechnicianEmployeeId, scope.ownEmployeeId),
            eq(amcContracts.salesOwnerId, scope.ownEmployeeId),
            eq(amcContracts.createdBy, scope.userId),
          )!,
        );
      }
    }

    if (query?.contractId) conditions.push(eq(amcVisits.amcContractId, query.contractId));
    if (query?.customerId) conditions.push(eq(amcContracts.customerId, query.customerId));
    if (query?.siteId) conditions.push(eq(amcContracts.siteId, query.siteId));
    if (query?.elevatorId) conditions.push(eq(amcVisits.elevatorId, query.elevatorId));
    if (query?.technicianEmployeeId) {
      conditions.push(eq(amcVisits.assignedEmployeeId, query.technicianEmployeeId));
    }
    if (query?.visitType && query.visitType !== 'all') {
      conditions.push(eq(amcVisits.visitType, query.visitType));
    }
    if (query?.status && query.status !== 'all') {
      conditions.push(eq(amcVisits.status, query.status));
    }
    if (query?.overdueOnly) {
      conditions.push(
        inArray(amcVisits.status, ['scheduled', 'assigned', 'in_progress', 'rescheduled']),
        sql`${amcVisits.scheduledDate} < ${todayStr}`,
      );
    }
    if (query?.fromDate) conditions.push(gte(amcVisits.scheduledDate, query.fromDate));
    if (query?.toDate) conditions.push(lte(amcVisits.scheduledDate, query.toDate));
    if (query?.updatedAfter) {
      conditions.push(gte(amcVisits.updatedAt, new Date(query.updatedAfter)));
    }

    if (query?.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(amcVisits.visitNumber, pattern),
        ilike(amcContracts.contractNumber, pattern),
        ilike(customers.companyName, pattern),
        ilike(sites.siteName, pattern),
        ilike(elevators.elevatorCode, pattern),
        ilike(elevators.elevatorName, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(elevators, eq(amcVisits.elevatorId, elevators.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        id: amcVisits.id,
        visitNumber: amcVisits.visitNumber,
        visitGroupCode: amcVisits.visitGroupCode,
        amcContractId: amcVisits.amcContractId,
        contractNumber: amcContracts.contractNumber,
        customerId: amcContracts.customerId,
        customerName: customers.companyName,
        siteId: amcContracts.siteId,
        siteName: sites.siteName,
        elevatorId: amcVisits.elevatorId,
        elevatorCode: elevators.elevatorCode,
        elevatorName: elevators.elevatorName,
        visitType: amcVisits.visitType,
        scheduledDate: amcVisits.scheduledDate,
        completedDate: amcVisits.completedDate,
        technicianEmployeeId: amcVisits.assignedEmployeeId,
        technicianName: employees.fullName,
        linkedTaskId: amcVisits.linkedTaskId,
        status: amcVisits.status,
        technicianSummary: amcVisits.technicianSummary,
        elevatorConditionOnExit: amcVisits.elevatorConditionOnExit,
        customerConfirmed: amcVisits.customerConfirmed,
        verifiedAt: amcVisits.verifiedAt,
        notes: amcVisits.remarks,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(elevators, eq(amcVisits.elevatorId, elevators.id))
      .leftJoin(employees, eq(amcVisits.assignedEmployeeId, employees.id))
      .where(whereClause)
      .orderBy(asc(amcVisits.scheduledDate), asc(elevators.elevatorCode), desc(amcVisits.createdAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const linkedTaskIds = rows.map((r) => r.linkedTaskId).filter((id): id is string => Boolean(id));
    const taskMap = new Map<string, { taskNumber: string; status: string }>();
    if (linkedTaskIds.length > 0) {
      const tRows = await db
        .select({ id: tasks.id, taskNumber: tasks.taskNumber, status: tasks.status })
        .from(tasks)
        .where(inArray(tasks.id, linkedTaskIds));
      for (const t of tRows) taskMap.set(t.id, { taskNumber: t.taskNumber, status: t.status });
    }

    const terminalStatuses = new Set<AmcVisitStatus>(['completed', 'verified', 'cancelled', 'missed']);

    return {
      totalItems,
      items: rows.map((r) => {
        const linked = r.linkedTaskId ? taskMap.get(r.linkedTaskId) : undefined;
        return {
          ...r,
          elevatorCode: r.elevatorCode ?? null,
          elevatorName: r.elevatorName ?? null,
          technicianName: r.technicianName ?? null,
          assignedEmployeeName: r.technicianName ?? null,
          linkedTaskNumber: linked?.taskNumber ?? null,
          linkedTaskStatus: linked?.status ?? null,
          isOverdue: !terminalStatuses.has(r.status) && r.scheduledDate < todayStr,
          verifiedByName: null,
          verifiedAt: r.verifiedAt ? r.verifiedAt.toISOString() : null,
        };
      }),
    };
  },

  async findVisitById(visitId: string) {
    const db = getDb();
    const [row] = await db
      .select({
        visit: amcVisits,
        contract: amcContracts,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .where(and(eq(amcVisits.id, visitId), isNull(amcContracts.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findVisitDetailById(visitId: string) {
    const db = getDb();
    const [row] = await db
      .select({
        visit: amcVisits,
        contract: amcContracts,
        customerName: customers.companyName,
        siteName: sites.siteName,
        siteAddress: sites.address,
        elevatorCode: elevators.elevatorCode,
        elevatorName: elevators.elevatorName,
        technicianName: employees.fullName,
      })
      .from(amcVisits)
      .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(elevators, eq(amcVisits.elevatorId, elevators.id))
      .leftJoin(employees, eq(amcVisits.assignedEmployeeId, employees.id))
      .where(and(eq(amcVisits.id, visitId), isNull(amcContracts.deletedAt)))
      .limit(1);
    if (!row) return null;

    let linkedTask: { id: string; taskNumber: string; status: string } | null = null;
    if (row.visit.linkedTaskId) {
      const [tRow] = await db
        .select({ id: tasks.id, taskNumber: tasks.taskNumber, status: tasks.status })
        .from(tasks)
        .where(eq(tasks.id, row.visit.linkedTaskId))
        .limit(1);
      linkedTask = tRow ?? null;
    }

    return {
      ...row,
      linkedTask,
    };
  },

  async generateVisitsForContract(
    contractId: string,
    input: GenerateAmcVisitsInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const settings = await getAmcSettings();

    return db.transaction(async (tx) => {
      const [contract] = await tx
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!contract) throw new NotFoundError('AMC contract not found');
      if (contract.status === 'cancelled' || contract.status === 'terminated') {
        throw new ConflictError(`Cannot generate visits for a ${contract.status} contract`);
      }

      const linkedElevators = await tx
        .select({ elevatorId: amcContractElevators.elevatorId })
        .from(amcContractElevators)
        .where(eq(amcContractElevators.amcContractId, contractId));

      const allowedIds = new Set(linkedElevators.map((e) => e.elevatorId));
      const targetElevatorIds = input.elevatorIds?.length
        ? input.elevatorIds.filter((id) => allowedIds.has(id))
        : Array.from(allowedIds);

      if (targetElevatorIds.length === 0) {
        throw new BadRequestError('No valid contract elevators selected for visit generation');
      }

      const fromDate = input.fromDate && input.fromDate >= contract.startDate
        ? input.fromDate
        : contract.startDate;
      const toDate = input.toDate && input.toDate <= contract.endDate
        ? input.toDate
        : contract.endDate;

      const holidayDates = input.shiftHolidays && settings.skipCompanyHolidaysOnSchedule
        ? await getHolidayDateSet(tx, fromDate, toDate)
        : undefined;

      const visitDates = generateAmcVisitDates({
        startDate: fromDate,
        endDate: toDate,
        visitFrequency: contract.visitFrequency,
        customVisitIntervalDays: contract.customVisitIntervalDays,
        preferredVisitDay: contract.preferredVisitDay,
        skipSundays: input.shiftHolidays ? settings.skipSundaysOnSchedule : false,
        skipHolidays: input.shiftHolidays ? settings.skipCompanyHolidaysOnSchedule : false,
        holidayDates,
      });

      const planned = buildMultiElevatorVisitPlan({
        contractNumber: contract.contractNumber,
        elevatorIds: targetElevatorIds,
        visitDates,
        visitType: input.visitType,
      });
      if (planned.length === 0) return { createdCount: 0, totalPlanned: 0 };

      const visitNumbers = await generateNextAmcVisitNumbers(tx, planned.length);
      const inserted = await tx
        .insert(amcVisits)
        .values(
          planned.map((p, idx) => ({
            visitNumber: visitNumbers[idx]!,
            visitGroupCode: p.visitGroupCode,
            amcContractId: contract.id,
            elevatorId: p.elevatorId,
            visitType: p.visitType,
            scheduledDate: p.scheduledDate,
            assignedEmployeeId: contract.technicianEmployeeId,
            status: contract.technicianEmployeeId ? ('assigned' as const) : ('scheduled' as const),
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: amcVisits.id });

      return { createdCount: inserted.length, totalPlanned: planned.length };
    });
  },

  async assignAndDispatchVisit(
    visitId: string,
    input: AssignAmcVisitInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          visit: amcVisits,
          contract: amcContracts,
          siteName: sites.siteName,
          siteAddress: sites.address,
        })
        .from(amcVisits)
        .innerJoin(amcContracts, eq(amcVisits.amcContractId, amcContracts.id))
        .innerJoin(sites, eq(amcContracts.siteId, sites.id))
        .where(and(eq(amcVisits.id, visitId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!row) throw new NotFoundError('AMC visit not found');

      const [tech] = await tx
        .select({ id: employees.id })
        .from(employees)
        .where(and(eq(employees.id, input.technicianEmployeeId), isNull(employees.deletedAt)))
        .limit(1);
      if (!tech) throw new NotFoundError('Assigned technician employee not found');

      const targetVisits =
        input.applyToVisitGroup && row.visit.visitGroupCode
          ? await tx
              .select()
              .from(amcVisits)
              .where(
                and(
                  eq(amcVisits.visitGroupCode, row.visit.visitGroupCode),
                  inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
                ),
              )
          : [row.visit];

      const dispatchedTaskIds: string[] = [];

      for (const v of targetVisits) {
        const nextScheduledDate = input.scheduledDate || v.scheduledDate;
        const isRescheduled = Boolean(input.scheduledDate && input.scheduledDate !== v.scheduledDate);
        let linkedTaskId = v.linkedTaskId;

        if (input.createFieldTask && !linkedTaskId) {
          const taskNumber = await generateNextTaskNumber(tx);
          const [createdTask] = await tx
            .insert(tasks)
            .values({
              taskNumber,
              title: `AMC ${v.visitType.replace(/_/g, ' ').toUpperCase()} — ${row.contract.contractNumber} (${row.siteName})`,
              description: v.remarks || `AMC Service Visit ${v.visitNumber ?? ''}`,
              taskCategory: 'field_service',
              taskType: 'amc_service',
              priority: v.visitType === 'emergency' ? 'emergency' : 'normal',
              status: 'scheduled',
              source: 'amc_schedule',
              customerId: row.contract.customerId,
              siteId: row.contract.siteId,
              siteName: row.siteName,
              siteAddress: row.siteAddress,
              elevatorId: v.elevatorId,
              amcContractId: row.contract.id,
              amcVisitId: v.id,
              teamLeaderEmployeeId: input.technicianEmployeeId,
              dueDate: nextScheduledDate,
              scheduledVisitDate: nextScheduledDate,
              createdBy: actorUserId,
              updatedBy: actorUserId,
            })
            .returning({ id: tasks.id });

          if (createdTask) {
            linkedTaskId = createdTask.id;
            dispatchedTaskIds.push(linkedTaskId);
            await tx.insert(taskAssignments).values({
              taskId: linkedTaskId,
              employeeId: input.technicianEmployeeId,
              role: 'lead',
              isPrimary: true,
              assignedBy: actorUserId,
            });
            await tx.insert(taskSchedules).values({
              taskId: linkedTaskId,
              scheduledDate: nextScheduledDate,
              employeeId: input.technicianEmployeeId,
              dispatchStatus: 'scheduled',
              createdByUserId: actorUserId,
            });
            await tx.insert(taskStatusHistory).values({
              taskId: linkedTaskId,
              fromStatus: null,
              toStatus: 'scheduled',
              remarks: `Dispatched from AMC visit ${v.visitNumber ?? v.id}`,
              changedByUserId: actorUserId,
            });

            if (row.contract.checklistTemplateId) {
              const templateItems = await tx
                .select()
                .from(taskChecklistTemplateItems)
                .where(eq(taskChecklistTemplateItems.templateId, row.contract.checklistTemplateId))
                .orderBy(asc(taskChecklistTemplateItems.sortOrder));
              if (templateItems.length > 0) {
                const [chk] = await tx
                  .insert(taskChecklists)
                  .values({
                    taskId: linkedTaskId,
                    templateId: row.contract.checklistTemplateId,
                    title: `${row.contract.contractNumber} PM Checklist`,
                  })
                  .returning({ id: taskChecklists.id });
                if (chk) {
                  await tx.insert(taskChecklistItems).values(
                    templateItems.map((ti) => ({
                      checklistId: chk.id,
                      title: ti.title,
                      sortOrder: ti.sortOrder,
                      isRequired: ti.isRequired,
                      requiresPhoto: ti.requiresPhoto,
                    })),
                  );
                }
              }
            }
          }
        } else if (linkedTaskId) {
          await tx
            .update(tasks)
            .set({
              teamLeaderEmployeeId: input.technicianEmployeeId,
              dueDate: nextScheduledDate,
              scheduledVisitDate: nextScheduledDate,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, linkedTaskId));
        }

        await tx
          .update(amcVisits)
          .set({
            assignedEmployeeId: input.technicianEmployeeId,
            scheduledDate: nextScheduledDate,
            rescheduledFromDate: isRescheduled ? v.scheduledDate : v.rescheduledFromDate,
            rescheduleReason: input.rescheduleReason || v.rescheduleReason,
            linkedTaskId,
            status: isRescheduled ? 'rescheduled' : 'assigned',
            updatedBy: actorUserId,
            updatedAt: new Date(),
          })
          .where(eq(amcVisits.id, v.id));
      }

      return { updatedVisitsCount: targetVisits.length, dispatchedTaskIds };
    });
  },

  async updateVisit(visitId: string, input: UpdateAmcVisitInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(amcVisits)
        .where(eq(amcVisits.id, visitId))
        .limit(1);
      if (!existing) return null;

      const techId = input.technicianEmployeeId ?? input.assignedEmployeeId ?? existing.assignedEmployeeId;
      const remarksVal = input.notes ?? input.remarks ?? existing.remarks;
      const isDone = input.status === 'completed' || input.status === 'verified';
      const completedDate = isDone
        ? input.completedDate || existing.completedDate || new Date().toISOString().slice(0, 10)
        : input.completedDate || existing.completedDate;
      const isRescheduled = Boolean(input.scheduledDate && input.scheduledDate !== existing.scheduledDate);

      const [updated] = await tx
        .update(amcVisits)
        .set({
          status: input.status,
          scheduledDate: input.scheduledDate || existing.scheduledDate,
          rescheduledFromDate: isRescheduled ? existing.scheduledDate : existing.rescheduledFromDate,
          rescheduleReason: input.rescheduleReason || existing.rescheduleReason,
          completedDate,
          assignedEmployeeId: techId,
          technicianSummary: input.technicianSummary ?? existing.technicianSummary,
          elevatorConditionOnExit: input.elevatorConditionOnExit ?? existing.elevatorConditionOnExit,
          checklistSummary: input.checklistSummary ?? existing.checklistSummary,
          verifiedByUserId:
            input.status === 'verified' ? actorUserId : existing.verifiedByUserId,
          verifiedAt: input.status === 'verified' ? new Date() : existing.verifiedAt,
          verificationRemarks: input.verificationRemarks ?? existing.verificationRemarks,
          remarks: remarksVal || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(amcVisits.id, visitId))
        .returning();

      if (updated?.linkedTaskId) {
        if (input.status === 'verified') {
          await tx
            .update(tasks)
            .set({ status: 'approved', completedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
            .where(and(eq(tasks.id, updated.linkedTaskId), ne(tasks.status, 'cancelled')));
        } else if (input.status === 'completed') {
          await tx
            .update(tasks)
            .set({ status: 'completed', completedAt: new Date(), updatedBy: actorUserId, updatedAt: new Date() })
            .where(and(eq(tasks.id, updated.linkedTaskId), ne(tasks.status, 'cancelled')));
        } else if (input.status === 'cancelled') {
          await tx
            .update(tasks)
            .set({ status: 'cancelled', updatedBy: actorUserId, updatedAt: new Date() })
            .where(eq(tasks.id, updated.linkedTaskId));
        }
      }

      if (
        updated &&
        updated.elevatorId &&
        isDone &&
        existing.status !== 'completed' &&
        existing.status !== 'verified'
      ) {
        const summary =
          input.technicianSummary ||
          remarksVal ||
          `AMC ${updated.visitType.replace(/_/g, ' ')} (${updated.visitNumber ?? updated.id}) completed`;
        await tx.insert(elevatorServiceHistory).values({
          elevatorId: updated.elevatorId,
          serviceDate: completedDate!,
          serviceType: `amc_${updated.visitType}`,
          technicianEmployeeId: techId,
          summary,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      return updated ?? null;
    });
  },

  async renewContract(
    oldContractId: string,
    input: RenewAmcContractInput,
    actorUserId: string,
  ) {
    const existing = await this.findContractById(oldContractId);
    if (!existing) return null;

    const elevatorIds = input.elevatorIds?.length
      ? input.elevatorIds
      : await this.getContractElevatorIds(oldContractId);

    const escalation = input.escalationPercent ?? 0;
    const prevValue = Number(existing.contractValue || '0');
    const resolvedContractValue =
      input.contractValue ??
      (input.baseAmount ? undefined : round2(prevValue * (1 + escalation / 100)));

    return this.createContractWithVisitsTransaction(
      {
        customerId: existing.customerId,
        siteId: existing.siteId,
        buildingId: existing.buildingId,
        packageId: existing.packageId,
        contractType: 'renewal',
        planType: input.planType ?? existing.planType,
        billingFrequency: input.billingFrequency ?? existing.billingFrequency,
        visitFrequency: input.visitFrequency ?? existing.visitFrequency,
        startDate: input.startDate,
        endDate: input.endDate,
        baseAmount: input.baseAmount,
        taxRatePercent: input.taxRatePercent ?? Number(existing.taxRatePercent),
        contractValue: resolvedContractValue,
        elevatorIds,
        technicianEmployeeId: input.technicianEmployeeId ?? existing.technicianEmployeeId,
        backupTechnicianEmployeeId: existing.backupTechnicianEmployeeId,
        salesOwnerId: existing.salesOwnerId,
        supervisorEmployeeId: existing.supervisorEmployeeId,
        sparePartsIncluded: existing.sparePartsIncluded,
        emergencyCalloutIncluded: existing.emergencyCalloutIncluded,
        includedCalloutsCount: existing.includedCalloutsCount,
        responseSlaHours: existing.responseSlaHours,
        resolutionSlaHours: existing.resolutionSlaHours,
        preferredVisitDay: existing.preferredVisitDay,
        scheduleMode: existing.scheduleMode,
        autoRenewal: existing.autoRenewal,
        checklistTemplateId: existing.checklistTemplateId,
        coverageScope: existing.coverageScope ?? undefined,
        exclusions: existing.exclusions ?? undefined,
        paymentTerms: existing.paymentTerms ?? undefined,
        slaNotes: existing.slaNotes ?? undefined,
        notes: input.notes || existing.notes || undefined,
        autoGenerateVisits: input.autoGenerateVisits,
        autoGenerateBilling: input.autoGenerateBilling,
        renewedFromContractId: oldContractId,
      },
      actorUserId,
    );
  },
};
