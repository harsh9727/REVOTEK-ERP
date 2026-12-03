import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  AmcBillingMilestoneItem,
  AmcContractDetailItem,
  AmcCoverageCheckResult,
  AmcPackageItem,
  AmcRenewalFollowupInput,
  AmcRenewalQueueItem,
  AmendAmcContractInput,
  CheckAmcCoverageQuery,
  CreateAmcBillingMilestoneInput,
  CreateAmcPackageInput,
  GenerateAmcBillingMilestoneInvoiceInput,
  ListAmcBillingMilestonesQuery,
  TransitionAmcContractStatusInput,
  UpdateAmcContractInput,
  UpdateAmcPackageInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcBillingSchedules,
  amcContractAmendments,
  amcContractElevators,
  amcContracts,
  amcContractStatusHistory,
  amcPackages,
  amcRenewalFollowups,
  amcVisits,
  commercialDocumentItems,
  commercialDocuments,
  customers,
  dmsDocuments,
  elevators,
  employees,
  expenses,
  items,
  serviceComplaints,
  sites,
  stockMovements,
  taskMaterialRequests,
  tasks,
  users,
} from '../../db/schema/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { getAmcSettings } from './amc-seed.helper.js';
import {
  generateNextAmcVisitNumbers,
  getHolidayDateSet,
  validateCustomerSiteAndElevators,
} from './amc.repository.js';
import { type AmcAccessScope, canAccessAmcContract } from './amc.scope.js';
import {
  buildMultiElevatorVisitPlan,
  calculateAmcPricing,
  evaluateAmcComplaintCoverage,
  generateAmcVisitDates,
  isAmcStatusTransitionAllowed,
} from './amc.utils.js';

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

type DbTx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

async function generateNextAmendmentNumber(tx: DbTx): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(71003)`);
  const year = new Date().getUTCFullYear();
  const [countRow] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(amcContractAmendments);
  const next = (countRow?.count ?? 0) + 1;
  return `AMCA-${year}-${String(next).padStart(4, '0')}`;
}

async function generateNextInvoiceNumber(tx: DbTx): Promise<string> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(71004)`);
  const [countRow] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(commercialDocuments)
    .where(eq(commercialDocuments.documentType, 'invoice'));
  const rows = await tx
    .select({ documentNumber: commercialDocuments.documentNumber })
    .from(commercialDocuments)
    .where(eq(commercialDocuments.documentType, 'invoice'))
    .orderBy(desc(commercialDocuments.createdAt))
    .limit(25);
  let maxSeq = 0;
  for (const r of rows) {
    const m = /(\d+)$/.exec(r.documentNumber);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  const next = Math.max(maxSeq, countRow?.count ?? 0) + 1;
  return `INV-${String(next).padStart(4, '0')}`;
}

export const amcOpsRepository = {
  // -------- Packages --------
  async listPackages(activeOnly = false): Promise<AmcPackageItem[]> {
    const db = getDb();
    const conditions: SQL[] = [isNull(amcPackages.deletedAt)];
    if (activeOnly) conditions.push(eq(amcPackages.isActive, true));
    const rows = await db
      .select()
      .from(amcPackages)
      .where(and(...conditions))
      .orderBy(asc(amcPackages.name));
    return rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createPackage(input: CreateAmcPackageInput, actorUserId: string): Promise<AmcPackageItem> {
    const db = getDb();
    const [existingCode] = await db
      .select({ id: amcPackages.id })
      .from(amcPackages)
      .where(eq(amcPackages.code, input.code))
      .limit(1);
    if (existingCode) throw new ConflictError(`Package code '${input.code}' already exists`);

    const [created] = await db
      .insert(amcPackages)
      .values({
        code: input.code,
        name: input.name,
        planType: input.planType,
        defaultBillingFrequency: input.defaultBillingFrequency,
        defaultVisitFrequency: input.defaultVisitFrequency,
        defaultDurationMonths: input.defaultDurationMonths,
        defaultPricePerElevator: input.defaultPricePerElevator.toFixed(2),
        defaultTaxRatePercent: input.defaultTaxRatePercent.toFixed(2),
        sparePartsIncluded: input.sparePartsIncluded,
        emergencyCalloutIncluded: input.emergencyCalloutIncluded,
        includedCalloutsCount: input.includedCalloutsCount,
        responseSlaHours: input.responseSlaHours,
        resolutionSlaHours: input.resolutionSlaHours,
        scopeSummary: input.scopeSummary || null,
        exclusionsSummary: input.exclusionsSummary || null,
        termsAndConditions: input.termsAndConditions || null,
        defaultChecklistItems: input.defaultChecklistItems,
        isActive: input.isActive,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    if (!created) throw new Error('Failed to create AMC package');
    return { ...created, createdAt: created.createdAt.toISOString() };
  },

  async updatePackage(id: string, input: UpdateAmcPackageInput, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(amcPackages)
      .where(and(eq(amcPackages.id, id), isNull(amcPackages.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('AMC package not found');

    const [updated] = await db
      .update(amcPackages)
      .set({
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.planType !== undefined ? { planType: input.planType } : {}),
        ...(input.defaultBillingFrequency !== undefined
          ? { defaultBillingFrequency: input.defaultBillingFrequency }
          : {}),
        ...(input.defaultVisitFrequency !== undefined
          ? { defaultVisitFrequency: input.defaultVisitFrequency }
          : {}),
        ...(input.defaultDurationMonths !== undefined
          ? { defaultDurationMonths: input.defaultDurationMonths }
          : {}),
        ...(input.defaultPricePerElevator !== undefined
          ? { defaultPricePerElevator: input.defaultPricePerElevator.toFixed(2) }
          : {}),
        ...(input.defaultTaxRatePercent !== undefined
          ? { defaultTaxRatePercent: input.defaultTaxRatePercent.toFixed(2) }
          : {}),
        ...(input.sparePartsIncluded !== undefined
          ? { sparePartsIncluded: input.sparePartsIncluded }
          : {}),
        ...(input.emergencyCalloutIncluded !== undefined
          ? { emergencyCalloutIncluded: input.emergencyCalloutIncluded }
          : {}),
        ...(input.includedCalloutsCount !== undefined
          ? { includedCalloutsCount: input.includedCalloutsCount }
          : {}),
        ...(input.responseSlaHours !== undefined ? { responseSlaHours: input.responseSlaHours } : {}),
        ...(input.resolutionSlaHours !== undefined
          ? { resolutionSlaHours: input.resolutionSlaHours }
          : {}),
        ...(input.scopeSummary !== undefined ? { scopeSummary: input.scopeSummary || null } : {}),
        ...(input.exclusionsSummary !== undefined
          ? { exclusionsSummary: input.exclusionsSummary || null }
          : {}),
        ...(input.termsAndConditions !== undefined
          ? { termsAndConditions: input.termsAndConditions || null }
          : {}),
        ...(input.defaultChecklistItems !== undefined
          ? { defaultChecklistItems: input.defaultChecklistItems }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(amcPackages.id, id))
      .returning();
    return updated ? { ...updated, createdAt: updated.createdAt.toISOString() } : null;
  },

  // -------- Contract 360 Detail --------
  async getContractDetail(
    contractId: string,
    scope?: AmcAccessScope,
  ): Promise<AmcContractDetailItem> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);

    const [row] = await db
      .select({
        contract: amcContracts,
        customerName: customers.companyName,
        siteName: sites.siteName,
        buildingName: sites.buildingName,
        packageName: amcPackages.name,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(amcPackages, eq(amcContracts.packageId, amcPackages.id))
      .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
      .limit(1);

    if (!row) throw new NotFoundError('AMC contract not found');
    const c = row.contract;

    if (scope && !scope.isFullAmcAccess) {
      const empVisits = scope.ownEmployeeId
        ? await db
            .select({ amcContractId: amcVisits.amcContractId })
            .from(amcVisits)
            .where(
              and(
                eq(amcVisits.amcContractId, contractId),
                eq(amcVisits.assignedEmployeeId, scope.ownEmployeeId),
              ),
            )
        : [];
      const visitSet = new Set(empVisits.map((v) => v.amcContractId));
      if (!canAccessAmcContract(scope, c, visitSet)) {
        throw new ForbiddenError('You do not have permission to view this AMC contract');
      }
    }

    const [
      empRows,
      userRows,
      elevRows,
      visitRows,
      milestoneRows,
      historyRows,
      amendmentRows,
      complaintRows,
      docRows,
      prevContractRow,
      invoiceDocs,
      expenseRows,
      spareRows,
    ] = await Promise.all([
      db.select({ id: employees.id, fullName: employees.fullName }).from(employees),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
      db
        .select({
          elevatorId: elevators.id,
          elevatorCode: elevators.elevatorCode,
          elevatorName: elevators.elevatorName,
          buildingName: sites.buildingName,
          stopsCount: elevators.stopsCount,
          serialNumber: elevators.serialNumber,
          allocatedValue: amcContractElevators.allocatedValue,
        })
        .from(amcContractElevators)
        .innerJoin(elevators, eq(amcContractElevators.elevatorId, elevators.id))
        .innerJoin(sites, eq(elevators.siteId, sites.id))
        .where(eq(amcContractElevators.amcContractId, contractId))
        .orderBy(asc(elevators.elevatorCode)),
      db
        .select()
        .from(amcVisits)
        .where(eq(amcVisits.amcContractId, contractId))
        .orderBy(asc(amcVisits.scheduledDate), asc(amcVisits.createdAt)),
      db
        .select({
          milestone: amcBillingSchedules,
          invoiceNumber: commercialDocuments.documentNumber,
          invoiceStatus: commercialDocuments.status,
          paidAmount: commercialDocuments.paidAmount,
        })
        .from(amcBillingSchedules)
        .leftJoin(
          commercialDocuments,
          eq(amcBillingSchedules.commercialDocumentId, commercialDocuments.id),
        )
        .where(eq(amcBillingSchedules.amcContractId, contractId))
        .orderBy(asc(amcBillingSchedules.milestoneNumber)),
      db
        .select()
        .from(amcContractStatusHistory)
        .where(eq(amcContractStatusHistory.amcContractId, contractId))
        .orderBy(desc(amcContractStatusHistory.createdAt)),
      db
        .select()
        .from(amcContractAmendments)
        .where(eq(amcContractAmendments.amcContractId, contractId))
        .orderBy(desc(amcContractAmendments.createdAt)),
      db
        .select({
          id: serviceComplaints.id,
          complaintNumber: serviceComplaints.complaintNumber,
          elevatorId: serviceComplaints.elevatorId,
          severity: serviceComplaints.severity,
          status: serviceComplaints.status,
          coverageOutcome: serviceComplaints.amcCoverageOutcome,
          reportedAt: serviceComplaints.reportedAt,
        })
        .from(serviceComplaints)
        .where(eq(serviceComplaints.amcContractId, contractId))
        .orderBy(desc(serviceComplaints.reportedAt)),
      db
        .select({
          id: dmsDocuments.id,
          documentNumber: dmsDocuments.documentNumber,
          title: dmsDocuments.title,
          categoryId: dmsDocuments.categoryId,
          fileSizeBytes: dmsDocuments.fileSizeBytes,
          createdAt: dmsDocuments.createdAt,
        })
        .from(dmsDocuments)
        .where(and(eq(dmsDocuments.amcContractId, contractId), isNull(dmsDocuments.deletedAt)))
        .orderBy(desc(dmsDocuments.createdAt)),
      c.renewedFromContractId
        ? db
            .select({ id: amcContracts.id, contractNumber: amcContracts.contractNumber })
            .from(amcContracts)
            .where(eq(amcContracts.id, c.renewedFromContractId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({
          totalAmount: commercialDocuments.totalAmount,
          paidAmount: commercialDocuments.paidAmount,
          status: commercialDocuments.status,
        })
        .from(commercialDocuments)
        .where(
          and(
            eq(commercialDocuments.amcContractId, contractId),
            eq(commercialDocuments.documentType, 'invoice'),
            ne(commercialDocuments.status, 'cancelled'),
            isNull(commercialDocuments.deletedAt),
          ),
        ),
      db
        .select({ amount: expenses.amount })
        .from(expenses)
        .where(
          and(
            eq(expenses.amcContractId, contractId),
            eq(expenses.status, 'approved'),
            isNull(expenses.deletedAt),
          ),
        ),
      db
        .select({
          consumedQty: taskMaterialRequests.consumedQty,
          issuedQty: taskMaterialRequests.issuedQty,
          unitCost: sql<string>`COALESCE(${stockMovements.unitCost}, ${items.unitCost})::text`,
        })
        .from(taskMaterialRequests)
        .innerJoin(tasks, eq(taskMaterialRequests.taskId, tasks.id))
        .innerJoin(items, eq(taskMaterialRequests.itemId, items.id))
        .leftJoin(stockMovements, eq(taskMaterialRequests.issueMovementId, stockMovements.id))
        .where(
          and(
            eq(tasks.amcContractId, contractId),
            inArray(taskMaterialRequests.status, ['issued', 'partially_returned', 'closed']),
          ),
        ),
    ]);

    const empMap = new Map(empRows.map((e) => [e.id, e.fullName]));
    const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));
    const elevCodeMap = new Map(elevRows.map((e) => [e.elevatorId, e]));

    // Build renewal chain (up to 10 hops back & forward)
    const chainContracts: Array<{
      id: string;
      contractNumber: string;
      startDate: string;
      endDate: string;
      contractValue: string;
      status: typeof c.status;
    }> = [
      {
        id: c.id,
        contractNumber: c.contractNumber,
        startDate: c.startDate,
        endDate: c.endDate,
        contractValue: c.contractValue,
        status: c.status,
      },
    ];
    let backId = c.renewedFromContractId;
    for (let i = 0; i < 8 && backId; i += 1) {
      const [prev] = await db
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.id, backId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!prev) break;
      chainContracts.unshift({
        id: prev.id,
        contractNumber: prev.contractNumber,
        startDate: prev.startDate,
        endDate: prev.endDate,
        contractValue: prev.contractValue,
        status: prev.status,
      });
      backId = prev.renewedFromContractId;
    }
    let fwdId: string | null = c.id;
    for (let i = 0; i < 8 && fwdId; i += 1) {
      const [nxt] = await db
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.renewedFromContractId, fwdId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!nxt) break;
      chainContracts.push({
        id: nxt.id,
        contractNumber: nxt.contractNumber,
        startDate: nxt.startDate,
        endDate: nxt.endDate,
        contractValue: nxt.contractValue,
        status: nxt.status,
      });
      fwdId = nxt.id;
    }

    const visitsMapped = visitRows.map((v) => {
      const elev = v.elevatorId ? elevCodeMap.get(v.elevatorId) : undefined;
      const techName = v.assignedEmployeeId ? empMap.get(v.assignedEmployeeId) ?? null : null;
      return {
        id: v.id,
        visitNumber: v.visitNumber,
        visitGroupCode: v.visitGroupCode,
        amcContractId: v.amcContractId,
        contractNumber: c.contractNumber,
        customerId: c.customerId,
        customerName: row.customerName,
        siteId: c.siteId,
        siteName: row.siteName,
        elevatorId: v.elevatorId,
        elevatorCode: elev?.elevatorCode ?? null,
        elevatorName: elev?.elevatorName ?? null,
        visitType: v.visitType,
        scheduledDate: v.scheduledDate,
        completedDate: v.completedDate,
        technicianEmployeeId: v.assignedEmployeeId,
        technicianName: techName,
        assignedEmployeeName: techName,
        linkedTaskId: v.linkedTaskId,
        linkedTaskNumber: null,
        linkedTaskStatus: null,
        status: v.status,
        isOverdue:
          !['completed', 'verified', 'cancelled', 'missed'].includes(v.status) &&
          v.scheduledDate < todayStr,
        technicianSummary: v.technicianSummary,
        elevatorConditionOnExit: v.elevatorConditionOnExit,
        customerConfirmed: v.customerConfirmed,
        verifiedByName: v.verifiedByUserId ? userMap.get(v.verifiedByUserId) ?? null : null,
        verifiedAt: v.verifiedAt ? v.verifiedAt.toISOString() : null,
        notes: v.remarks,
      };
    });

    const invoicedTotal = round2(
      invoiceDocs.reduce((acc, inv) => acc + Number(inv.totalAmount || '0'), 0),
    );
    const collectedTotal = round2(
      invoiceDocs.reduce((acc, inv) => acc + Number(inv.paidAmount || '0'), 0),
    );
    const directExpensesTotal = round2(
      expenseRows.reduce((acc, exp) => acc + Number(exp.amount || '0'), 0),
    );
    const sparePartsCostTotal = round2(
      spareRows.reduce((acc, sp) => {
        const qty = Number(sp.consumedQty ?? sp.issuedQty ?? '0');
        return acc + qty * Number(sp.unitCost || '0');
      }, 0),
    );
    const contractVal = Number(c.contractValue || '0');
    const totalCost = round2(directExpensesTotal + sparePartsCostTotal);
    const netMargin = round2(contractVal - totalCost);
    const marginPercent = contractVal > 0 ? round2((netMargin / contractVal) * 100) : 0;

    return {
      id: c.id,
      contractNumber: c.contractNumber,
      contractType: c.contractType,
      customerId: c.customerId,
      customerName: row.customerName,
      siteId: c.siteId,
      siteName: row.siteName,
      buildingId: c.buildingId,
      buildingName: row.buildingName,
      packageId: c.packageId,
      packageName: row.packageName,
      planType: c.planType,
      billingFrequency: c.billingFrequency,
      visitFrequency: c.visitFrequency,
      customVisitIntervalDays: c.customVisitIntervalDays,
      startDate: c.startDate,
      endDate: c.endDate,
      baseAmount: c.baseAmount,
      discountType: c.discountType,
      discountValue: c.discountValue,
      taxRatePercent: c.taxRatePercent,
      taxAmount: c.taxAmount,
      isInterstateGst: c.isInterstateGst,
      contractValue: c.contractValue,
      status: c.status,
      daysRemaining: Math.ceil((Date.parse(c.endDate) - Date.parse(todayStr)) / 86_400_000),
      elevatorCount: elevRows.length,
      elevatorNames: elevRows.map((e) => e.elevatorName),
      technicianEmployeeId: c.technicianEmployeeId,
      technicianName: c.technicianEmployeeId ? empMap.get(c.technicianEmployeeId) ?? null : null,
      backupTechnicianEmployeeId: c.backupTechnicianEmployeeId,
      backupTechnicianName: c.backupTechnicianEmployeeId
        ? empMap.get(c.backupTechnicianEmployeeId) ?? null
        : null,
      salesOwnerId: c.salesOwnerId,
      salesOwnerName: c.salesOwnerId ? empMap.get(c.salesOwnerId) ?? null : null,
      supervisorEmployeeId: c.supervisorEmployeeId,
      supervisorName: c.supervisorEmployeeId ? empMap.get(c.supervisorEmployeeId) ?? null : null,
      sparePartsIncluded: c.sparePartsIncluded,
      emergencyCalloutIncluded: c.emergencyCalloutIncluded,
      includedCalloutsCount: c.includedCalloutsCount,
      responseSlaHours: c.responseSlaHours,
      resolutionSlaHours: c.resolutionSlaHours,
      preferredVisitDay: c.preferredVisitDay,
      scheduleMode: c.scheduleMode,
      autoRenewal: c.autoRenewal,
      checklistTemplateId: c.checklistTemplateId,
      sourceEstimateId: c.sourceEstimateId,
      sourceAmcOpportunityId: c.sourceAmcOpportunityId,
      signedDocumentMediaId: c.signedDocumentMediaId,
      coverageScope: c.coverageScope,
      exclusions: c.exclusions,
      paymentTerms: c.paymentTerms,
      slaNotes: c.slaNotes,
      approvedByUserId: c.approvedByUserId,
      approvedAt: c.approvedAt ? c.approvedAt.toISOString() : null,
      previousContractId: c.renewedFromContractId,
      previousContractNumber: prevContractRow[0]?.contractNumber ?? null,
      totalVisitsScheduled: visitsMapped.length,
      totalVisitsCompleted: visitsMapped.filter(
        (v) => v.status === 'completed' || v.status === 'verified',
      ).length,
      invoicedAmount: invoicedTotal.toFixed(2),
      collectedAmount: collectedTotal.toFixed(2),
      notes: c.notes,
      createdAt: c.createdAt.toISOString(),
      elevators: elevRows.map((e) => {
        const eVisits = visitsMapped.filter((v) => v.elevatorId === e.elevatorId);
        const done = eVisits.filter((v) => v.status === 'completed' || v.status === 'verified');
        const lastDone = done.sort((a, b) =>
          (b.completedDate ?? b.scheduledDate).localeCompare(a.completedDate ?? a.scheduledDate),
        )[0];
        return {
          elevatorId: e.elevatorId,
          elevatorCode: e.elevatorCode,
          elevatorName: e.elevatorName,
          buildingName: e.buildingName,
          floorRange: `${e.stopsCount} stops`,
          serialNumber: e.serialNumber,
          allocatedValue: e.allocatedValue,
          scheduledVisitsCount: eVisits.length,
          completedVisitsCount: done.length,
          lastServicedDate: lastDone?.completedDate ?? lastDone?.scheduledDate ?? null,
        };
      }),
      visits: visitsMapped,
      billingMilestones: milestoneRows.map((m) => ({
        id: m.milestone.id,
        amcContractId: m.milestone.amcContractId,
        contractNumber: c.contractNumber,
        customerId: c.customerId,
        customerName: row.customerName,
        milestoneNumber: m.milestone.milestoneNumber,
        milestoneLabel: m.milestone.milestoneLabel,
        dueDate: m.milestone.dueDate,
        amountBeforeTax: m.milestone.amountBeforeTax,
        taxRatePercent: m.milestone.taxRatePercent,
        taxAmount: m.milestone.taxAmount,
        totalAmount: m.milestone.totalAmount,
        status: m.milestone.status,
        commercialDocumentId: m.milestone.commercialDocumentId,
        invoiceNumber: m.invoiceNumber ?? null,
        invoiceStatus: m.invoiceStatus ?? null,
        paidAmount: m.paidAmount ?? '0.00',
        notes: m.milestone.notes,
      })),
      statusHistory: historyRows.map((h) => ({
        id: h.id,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        reason: h.reason,
        changedByName: h.changedByUserId ? userMap.get(h.changedByUserId) ?? null : null,
        createdAt: h.createdAt.toISOString(),
      })),
      amendments: amendmentRows.map((a) => ({
        id: a.id,
        amendmentNumber: a.amendmentNumber,
        amendmentType: a.amendmentType,
        summary: a.summary,
        previousValue: a.previousValue,
        newValue: a.newValue,
        changedByName: a.changedByUserId ? userMap.get(a.changedByUserId) ?? null : null,
        createdAt: a.createdAt.toISOString(),
      })),
      renewalChain: chainContracts,
      complaints: complaintRows.map((comp) => ({
        id: comp.id,
        complaintNumber: comp.complaintNumber,
        elevatorName: comp.elevatorId ? elevCodeMap.get(comp.elevatorId)?.elevatorName ?? null : null,
        severity: comp.severity,
        status: comp.status,
        coverageOutcome: comp.coverageOutcome,
        reportedAt: comp.reportedAt.toISOString(),
      })),
      documents: docRows.map((d) => ({
        id: d.id,
        documentNumber: d.documentNumber,
        title: d.title,
        category: d.categoryId,
        fileSizeBytes: d.fileSizeBytes,
        createdAt: d.createdAt.toISOString(),
      })),
      profitability: {
        contractValue: contractVal,
        invoicedTotal,
        collectedTotal,
        outstandingTotal: round2(Math.max(0, invoicedTotal - collectedTotal)),
        directExpensesTotal,
        sparePartsCostTotal,
        totalCost,
        netMargin,
        marginPercent,
      },
    };
  },

  // -------- Contract Status Lifecycle --------
  async transitionContractStatus(
    contractId: string,
    input: TransitionAmcContractStatusInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const settings = await getAmcSettings();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('AMC contract not found');

      if (!isAmcStatusTransitionAllowed(existing.status, input.toStatus)) {
        throw new ConflictError(
          `Cannot transition AMC contract from '${existing.status}' to '${input.toStatus}'`,
        );
      }

      const [updated] = await tx
        .update(amcContracts)
        .set({
          status: input.toStatus,
          ...(input.toStatus === 'active' && !existing.approvedAt
            ? { approvedByUserId: actorUserId, approvedAt: new Date() }
            : {}),
          ...(input.toStatus === 'terminated' || input.toStatus === 'cancelled'
            ? { terminatedAt: new Date(), terminationReason: input.reason }
            : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(amcContracts.id, contractId))
        .returning();

      await tx.insert(amcContractStatusHistory).values({
        amcContractId: contractId,
        fromStatus: existing.status,
        toStatus: input.toStatus,
        reason: input.reason,
        effectiveDate: input.effectiveDate || new Date().toISOString().slice(0, 10),
        changedByUserId: actorUserId,
      });

      if (input.toStatus === 'terminated' || input.toStatus === 'cancelled') {
        await tx
          .update(amcVisits)
          .set({ status: 'cancelled', updatedBy: actorUserId, updatedAt: new Date() })
          .where(
            and(
              eq(amcVisits.amcContractId, contractId),
              inArray(amcVisits.status, ['scheduled', 'assigned', 'rescheduled']),
            ),
          );
        await tx
          .update(amcBillingSchedules)
          .set({ status: 'cancelled', updatedBy: actorUserId, updatedAt: new Date() })
          .where(
            and(
              eq(amcBillingSchedules.amcContractId, contractId),
              eq(amcBillingSchedules.status, 'pending'),
            ),
          );
      } else if (input.toStatus === 'active' && settings.autoGenerateVisitsOnActivation) {
        const [existingVisitsCount] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(amcVisits)
          .where(eq(amcVisits.amcContractId, contractId));
        if ((existingVisitsCount?.count ?? 0) === 0) {
          const elevs = await tx
            .select({ elevatorId: amcContractElevators.elevatorId })
            .from(amcContractElevators)
            .where(eq(amcContractElevators.amcContractId, contractId));
          const holidayDates = settings.skipCompanyHolidaysOnSchedule
            ? await getHolidayDateSet(tx, existing.startDate, existing.endDate)
            : undefined;
          const dates = generateAmcVisitDates({
            startDate: existing.startDate,
            endDate: existing.endDate,
            visitFrequency: existing.visitFrequency,
            customVisitIntervalDays: existing.customVisitIntervalDays,
            preferredVisitDay: existing.preferredVisitDay,
            skipSundays: settings.skipSundaysOnSchedule,
            skipHolidays: settings.skipCompanyHolidaysOnSchedule,
            holidayDates,
          });
          const planned = buildMultiElevatorVisitPlan({
            contractNumber: existing.contractNumber,
            elevatorIds: elevs.map((e) => e.elevatorId),
            visitDates: dates,
            visitType: 'preventive_maintenance',
          });
          if (planned.length > 0) {
            const nums = await generateNextAmcVisitNumbers(tx, planned.length);
            await tx
              .insert(amcVisits)
              .values(
                planned.map((p, idx) => ({
                  visitNumber: nums[idx]!,
                  visitGroupCode: p.visitGroupCode,
                  amcContractId: contractId,
                  elevatorId: p.elevatorId,
                  visitType: p.visitType,
                  scheduledDate: p.scheduledDate,
                  assignedEmployeeId: existing.technicianEmployeeId,
                  status: existing.technicianEmployeeId
                    ? ('assigned' as const)
                    : ('scheduled' as const),
                  createdBy: actorUserId,
                  updatedBy: actorUserId,
                })),
              )
              .onConflictDoNothing();
          }
        }
      }

      return updated;
    });
  },

  // -------- Contract Update + Amendment + Safe Visit Reconciliation --------
  async updateContract(
    contractId: string,
    input: UpdateAmcContractInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const settings = await getAmcSettings();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('AMC contract not found');

      if (input.status && !isAmcStatusTransitionAllowed(existing.status, input.status)) {
        throw new ConflictError(
          `Cannot transition AMC contract from '${existing.status}' to '${input.status}'`,
        );
      }

      const targetSiteId = input.siteId ?? existing.siteId;
      if (input.elevatorIds) {
        await validateCustomerSiteAndElevators(tx, existing.customerId, targetSiteId, input.elevatorIds);
      } else if (input.siteId && input.siteId !== existing.siteId) {
        const curElevs = await tx
          .select({ elevatorId: amcContractElevators.elevatorId })
          .from(amcContractElevators)
          .where(eq(amcContractElevators.amcContractId, contractId));
        await validateCustomerSiteAndElevators(
          tx,
          existing.customerId,
          targetSiteId,
          curElevs.map((e) => e.elevatorId),
        );
      }

      const nextStartDate = input.startDate ?? existing.startDate;
      const nextEndDate = input.endDate ?? existing.endDate;
      if (nextEndDate < nextStartDate) {
        throw new BadRequestError('End date must be on or after start date');
      }

      const shouldRecalcPrice =
        input.baseAmount !== undefined ||
        input.discountType !== undefined ||
        input.discountValue !== undefined ||
        input.taxRatePercent !== undefined ||
        input.contractValue !== undefined;

      const pricing = shouldRecalcPrice
        ? calculateAmcPricing({
            baseAmount: input.baseAmount,
            discountType: input.discountType ?? existing.discountType,
            discountValue: input.discountValue ?? Number(existing.discountValue),
            taxRatePercent: input.taxRatePercent ?? Number(existing.taxRatePercent),
            contractValue: input.contractValue ?? Number(existing.contractValue),
          })
        : null;

      const [updated] = await tx
        .update(amcContracts)
        .set({
          ...(input.siteId !== undefined ? { siteId: input.siteId } : {}),
          ...(input.buildingId !== undefined ? { buildingId: input.buildingId || null } : {}),
          ...(input.packageId !== undefined ? { packageId: input.packageId || null } : {}),
          ...(input.planType !== undefined ? { planType: input.planType } : {}),
          ...(input.billingFrequency !== undefined ? { billingFrequency: input.billingFrequency } : {}),
          ...(input.visitFrequency !== undefined ? { visitFrequency: input.visitFrequency } : {}),
          ...(input.customVisitIntervalDays !== undefined
            ? { customVisitIntervalDays: input.customVisitIntervalDays }
            : {}),
          startDate: nextStartDate,
          endDate: nextEndDate,
          ...(pricing
            ? {
                baseAmount: pricing.baseAmount.toFixed(2),
                discountType: input.discountType ?? existing.discountType,
                discountValue: pricing.discountAmount.toFixed(2),
                taxRatePercent: pricing.taxRatePercent.toFixed(2),
                taxAmount: pricing.taxAmount.toFixed(2),
                contractValue: pricing.contractValue.toFixed(2),
              }
            : {}),
          ...(input.isInterstateGst !== undefined ? { isInterstateGst: input.isInterstateGst } : {}),
          ...(input.technicianEmployeeId !== undefined
            ? { technicianEmployeeId: input.technicianEmployeeId || null }
            : {}),
          ...(input.backupTechnicianEmployeeId !== undefined
            ? { backupTechnicianEmployeeId: input.backupTechnicianEmployeeId || null }
            : {}),
          ...(input.salesOwnerId !== undefined ? { salesOwnerId: input.salesOwnerId || null } : {}),
          ...(input.supervisorEmployeeId !== undefined
            ? { supervisorEmployeeId: input.supervisorEmployeeId || null }
            : {}),
          ...(input.sparePartsIncluded !== undefined
            ? { sparePartsIncluded: input.sparePartsIncluded }
            : {}),
          ...(input.emergencyCalloutIncluded !== undefined
            ? { emergencyCalloutIncluded: input.emergencyCalloutIncluded }
            : {}),
          ...(input.includedCalloutsCount !== undefined
            ? { includedCalloutsCount: input.includedCalloutsCount }
            : {}),
          ...(input.responseSlaHours !== undefined ? { responseSlaHours: input.responseSlaHours } : {}),
          ...(input.resolutionSlaHours !== undefined
            ? { resolutionSlaHours: input.resolutionSlaHours }
            : {}),
          ...(input.preferredVisitDay !== undefined
            ? { preferredVisitDay: input.preferredVisitDay }
            : {}),
          ...(input.autoRenewal !== undefined ? { autoRenewal: input.autoRenewal } : {}),
          ...(input.checklistTemplateId !== undefined
            ? { checklistTemplateId: input.checklistTemplateId || null }
            : {}),
          ...(input.signedDocumentMediaId !== undefined
            ? { signedDocumentMediaId: input.signedDocumentMediaId || null }
            : {}),
          ...(input.coverageScope !== undefined ? { coverageScope: input.coverageScope || null } : {}),
          ...(input.exclusions !== undefined ? { exclusions: input.exclusions || null } : {}),
          ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms || null } : {}),
          ...(input.slaNotes !== undefined ? { slaNotes: input.slaNotes || null } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes || null } : {}),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(amcContracts.id, contractId))
        .returning();

      if (input.status && input.status !== existing.status) {
        await tx.insert(amcContractStatusHistory).values({
          amcContractId: contractId,
          fromStatus: existing.status,
          toStatus: input.status,
          reason: input.amendmentReason || 'Contract status updated',
          changedByUserId: actorUserId,
        });
      }

      if (input.elevatorIds) {
        const uniqueIds = Array.from(new Set(input.elevatorIds));
        await tx
          .delete(amcContractElevators)
          .where(eq(amcContractElevators.amcContractId, contractId));
        const alloc = round2(Number(updated!.contractValue) / uniqueIds.length);
        await tx.insert(amcContractElevators).values(
          uniqueIds.map((elevatorId) => ({
            amcContractId: contractId,
            elevatorId,
            allocatedValue: alloc.toFixed(2),
          })),
        );
      }

      if (
        input.reconcileFutureVisits &&
        (input.elevatorIds ||
          (input.endDate && input.endDate !== existing.endDate) ||
          (input.visitFrequency && input.visitFrequency !== existing.visitFrequency))
      ) {
        const todayStr = new Date().toISOString().slice(0, 10);
        const curElevRows = await tx
          .select({ elevatorId: amcContractElevators.elevatorId })
          .from(amcContractElevators)
          .where(eq(amcContractElevators.amcContractId, contractId));
        const activeElevatorIds = curElevRows.map((r) => r.elevatorId);

        // Preserve completed/verified/in_progress/past visits; cancel future unstarted scheduled/assigned visits
        await tx
          .update(amcVisits)
          .set({ status: 'cancelled', updatedBy: actorUserId, updatedAt: new Date() })
          .where(
            and(
              eq(amcVisits.amcContractId, contractId),
              gte(amcVisits.scheduledDate, todayStr),
              inArray(amcVisits.status, ['scheduled', 'assigned']),
              activeElevatorIds.length > 0
                ? sql`${amcVisits.elevatorId} IS NULL OR ${amcVisits.elevatorId} NOT IN (${sql.join(
                    activeElevatorIds.map((id) => sql`${id}`),
                    sql`, `,
                  )}) OR ${amcVisits.scheduledDate} > ${nextEndDate}`
                : sql`${amcVisits.scheduledDate} > ${nextEndDate}`,
            ),
          );

        const holidayDates = settings.skipCompanyHolidaysOnSchedule
          ? await getHolidayDateSet(tx, todayStr > nextStartDate ? todayStr : nextStartDate, nextEndDate)
          : undefined;
        const dates = generateAmcVisitDates({
          startDate: todayStr > nextStartDate ? todayStr : nextStartDate,
          endDate: nextEndDate,
          visitFrequency: updated!.visitFrequency,
          customVisitIntervalDays: updated!.customVisitIntervalDays,
          preferredVisitDay: updated!.preferredVisitDay,
          skipSundays: settings.skipSundaysOnSchedule,
          skipHolidays: settings.skipCompanyHolidaysOnSchedule,
          holidayDates,
        });
        const planned = buildMultiElevatorVisitPlan({
          contractNumber: updated!.contractNumber,
          elevatorIds: activeElevatorIds,
          visitDates: dates,
          visitType: 'preventive_maintenance',
        });
        if (planned.length > 0) {
          const nums = await generateNextAmcVisitNumbers(tx, planned.length);
          await tx
            .insert(amcVisits)
            .values(
              planned.map((p, idx) => ({
                visitNumber: nums[idx]!,
                visitGroupCode: p.visitGroupCode,
                amcContractId: contractId,
                elevatorId: p.elevatorId,
                visitType: p.visitType,
                scheduledDate: p.scheduledDate,
                assignedEmployeeId: updated!.technicianEmployeeId,
                status: updated!.technicianEmployeeId ? ('assigned' as const) : ('scheduled' as const),
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })),
            )
            .onConflictDoNothing();
        }
      }

      if (input.amendmentReason) {
        const amendmentNumber = await generateNextAmendmentNumber(tx);
        await tx.insert(amcContractAmendments).values({
          amendmentNumber,
          amcContractId: contractId,
          amendmentType: 'contract_update',
          summary: input.amendmentReason,
          previousValue: existing.contractValue,
          newValue: updated!.contractValue,
          changedByUserId: actorUserId,
        });
      }

      return updated;
    });
  },

  async amendContract(
    contractId: string,
    input: AmendAmcContractInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const settings = await getAmcSettings();

    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('AMC contract not found');
      if (['cancelled', 'terminated', 'renewed'].includes(existing.status)) {
        throw new ConflictError(`Cannot amend a contract in '${existing.status}' state`);
      }

      const currentElevs = await tx
        .select({ elevatorId: amcContractElevators.elevatorId })
        .from(amcContractElevators)
        .where(eq(amcContractElevators.amcContractId, contractId));

      const nextSet = new Set(currentElevs.map((e) => e.elevatorId));
      for (const id of input.addElevatorIds) nextSet.add(id);
      for (const id of input.removeElevatorIds) nextSet.delete(id);

      const finalElevatorIds = Array.from(nextSet);
      await validateCustomerSiteAndElevators(tx, existing.customerId, existing.siteId, finalElevatorIds);

      const nextEndDate = input.newEndDate || existing.endDate;
      if (nextEndDate < existing.startDate) {
        throw new BadRequestError('Amended end date cannot be before start date');
      }

      const nextContractValue = input.newContractValue ?? Number(existing.contractValue);
      const nextVisitFreq = input.newVisitFrequency ?? existing.visitFrequency;
      const nextTechId =
        input.newTechnicianEmployeeId !== undefined
          ? input.newTechnicianEmployeeId || null
          : existing.technicianEmployeeId;

      await tx
        .update(amcContracts)
        .set({
          endDate: nextEndDate,
          visitFrequency: nextVisitFreq,
          contractValue: nextContractValue.toFixed(2),
          technicianEmployeeId: nextTechId,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(amcContracts.id, contractId));

      await tx
        .delete(amcContractElevators)
        .where(eq(amcContractElevators.amcContractId, contractId));
      const alloc = round2(nextContractValue / finalElevatorIds.length);
      await tx.insert(amcContractElevators).values(
        finalElevatorIds.map((elevatorId) => ({
          amcContractId: contractId,
          elevatorId,
          allocatedValue: alloc.toFixed(2),
        })),
      );

      if (input.reconcileFutureVisits) {
        const todayStr = new Date().toISOString().slice(0, 10);
        if (input.removeElevatorIds.length > 0) {
          await tx
            .update(amcVisits)
            .set({ status: 'cancelled', updatedBy: actorUserId, updatedAt: new Date() })
            .where(
              and(
                eq(amcVisits.amcContractId, contractId),
                inArray(amcVisits.elevatorId, input.removeElevatorIds),
                gte(amcVisits.scheduledDate, todayStr),
                inArray(amcVisits.status, ['scheduled', 'assigned']),
              ),
            );
        }

        const holidayDates = settings.skipCompanyHolidaysOnSchedule
          ? await getHolidayDateSet(tx, todayStr > existing.startDate ? todayStr : existing.startDate, nextEndDate)
          : undefined;
        const dates = generateAmcVisitDates({
          startDate: todayStr > existing.startDate ? todayStr : existing.startDate,
          endDate: nextEndDate,
          visitFrequency: nextVisitFreq,
          customVisitIntervalDays: existing.customVisitIntervalDays,
          preferredVisitDay: existing.preferredVisitDay,
          skipSundays: settings.skipSundaysOnSchedule,
          skipHolidays: settings.skipCompanyHolidaysOnSchedule,
          holidayDates,
        });
        const planned = buildMultiElevatorVisitPlan({
          contractNumber: existing.contractNumber,
          elevatorIds: finalElevatorIds,
          visitDates: dates,
          visitType: 'preventive_maintenance',
        });
        if (planned.length > 0) {
          const nums = await generateNextAmcVisitNumbers(tx, planned.length);
          await tx
            .insert(amcVisits)
            .values(
              planned.map((p, idx) => ({
                visitNumber: nums[idx]!,
                visitGroupCode: p.visitGroupCode,
                amcContractId: contractId,
                elevatorId: p.elevatorId,
                visitType: p.visitType,
                scheduledDate: p.scheduledDate,
                assignedEmployeeId: nextTechId,
                status: nextTechId ? ('assigned' as const) : ('scheduled' as const),
                createdBy: actorUserId,
                updatedBy: actorUserId,
              })),
            )
            .onConflictDoNothing();
        }
      }

      const amendmentNumber = await generateNextAmendmentNumber(tx);
      const [amendment] = await tx
        .insert(amcContractAmendments)
        .values({
          amendmentNumber,
          amcContractId: contractId,
          amendmentType: input.amendmentType,
          summary: input.summary,
          previousSnapshot: {
            endDate: existing.endDate,
            visitFrequency: existing.visitFrequency,
            elevatorCount: currentElevs.length,
          },
          newSnapshot: {
            endDate: nextEndDate,
            visitFrequency: nextVisitFreq,
            elevatorCount: finalElevatorIds.length,
          },
          previousValue: existing.contractValue,
          newValue: nextContractValue.toFixed(2),
          changedByUserId: actorUserId,
        })
        .returning();

      return amendment;
    });
  },

  // -------- Renewals Queue & Followups --------
  async listRenewalsQueue(daysWindow = 90, scope?: AmcAccessScope): Promise<AmcRenewalQueueItem[]> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const horizonStr = new Date(Date.now() + daysWindow * 86_400_000).toISOString().slice(0, 10);

    const conditions: SQL[] = [
      isNull(amcContracts.deletedAt),
      inArray(amcContracts.status, ['active', 'expired']),
      lte(amcContracts.endDate, horizonStr),
    ];
    if (scope && !scope.isFullAmcAccess && scope.ownEmployeeId) {
      conditions.push(
        or(
          eq(amcContracts.salesOwnerId, scope.ownEmployeeId),
          eq(amcContracts.technicianEmployeeId, scope.ownEmployeeId),
          eq(amcContracts.createdBy, scope.userId),
        )!,
      );
    }

    const rows = await db
      .select({
        contract: amcContracts,
        customerName: customers.companyName,
        siteName: sites.siteName,
        salesOwnerName: employees.fullName,
        followup: amcRenewalFollowups,
      })
      .from(amcContracts)
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .innerJoin(sites, eq(amcContracts.siteId, sites.id))
      .leftJoin(employees, eq(amcContracts.salesOwnerId, employees.id))
      .leftJoin(amcRenewalFollowups, eq(amcRenewalFollowups.amcContractId, amcContracts.id))
      .where(and(...conditions))
      .orderBy(asc(amcContracts.endDate));

    if (rows.length === 0) return [];
    const elevCounts = await db
      .select({
        amcContractId: amcContractElevators.amcContractId,
        count: sql<number>`count(*)::int`,
      })
      .from(amcContractElevators)
      .where(inArray(amcContractElevators.amcContractId, rows.map((r) => r.contract.id)))
      .groupBy(amcContractElevators.amcContractId);
    const elevMap = new Map(elevCounts.map((e) => [e.amcContractId, e.count]));
    const todayMs = Date.parse(todayStr);

    return rows.map((r) => ({
      contractId: r.contract.id,
      contractNumber: r.contract.contractNumber,
      customerId: r.contract.customerId,
      customerName: r.customerName,
      siteName: r.siteName,
      planType: r.contract.planType,
      endDate: r.contract.endDate,
      daysRemaining: Math.ceil((Date.parse(r.contract.endDate) - todayMs) / 86_400_000),
      currentValue: r.contract.contractValue,
      elevatorCount: elevMap.get(r.contract.id) ?? 0,
      salesOwnerName: r.salesOwnerName ?? null,
      followupStatus: r.followup?.status ?? 'open',
      followupDate: r.followup?.followupDate ?? null,
      proposedValue: r.followup?.proposedValue ?? null,
      lostReason: r.followup?.lostReason ?? null,
      notes: r.followup?.notes ?? null,
    }));
  },

  async upsertRenewalFollowup(
    contractId: string,
    input: AmcRenewalFollowupInput,
    actorUserId: string,
  ) {
    const db = getDb();
    const [existing] = await db
      .select({ id: amcContracts.id })
      .from(amcContracts)
      .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
      .limit(1);
    if (!existing) throw new NotFoundError('AMC contract not found');

    const [saved] = await db
      .insert(amcRenewalFollowups)
      .values({
        amcContractId: contractId,
        status: input.status,
        followupDate: input.followupDate || null,
        proposedValue:
          input.proposedValue !== undefined && input.proposedValue !== null
            ? input.proposedValue.toFixed(2)
            : null,
        lostReason: input.lostReason || null,
        notes: input.notes || null,
        ownerEmployeeId: input.ownerEmployeeId || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: amcRenewalFollowups.amcContractId,
        set: {
          status: input.status,
          followupDate: input.followupDate || null,
          proposedValue:
            input.proposedValue !== undefined && input.proposedValue !== null
              ? input.proposedValue.toFixed(2)
              : null,
          lostReason: input.lostReason || null,
          notes: input.notes || null,
          ownerEmployeeId: input.ownerEmployeeId || null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        },
      })
      .returning();
    return saved;
  },

  // -------- Billing Milestones <-> Commercial Invoices --------
  async listBillingMilestones(
    query: ListAmcBillingMilestonesQuery,
  ): Promise<{ items: AmcBillingMilestoneItem[]; totalItems: number }> {
    const db = getDb();
    const todayStr = new Date().toISOString().slice(0, 10);
    const conditions: SQL[] = [isNull(amcContracts.deletedAt)];

    if (query.contractId) conditions.push(eq(amcBillingSchedules.amcContractId, query.contractId));
    if (query.customerId) conditions.push(eq(amcContracts.customerId, query.customerId));
    if (query.status && query.status !== 'all') {
      conditions.push(eq(amcBillingSchedules.status, query.status));
    }
    if (query.overdueOnly) {
      conditions.push(
        inArray(amcBillingSchedules.status, ['pending', 'invoiced', 'partially_paid']),
        sql`${amcBillingSchedules.dueDate} < ${todayStr}`,
      );
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcBillingSchedules)
      .innerJoin(amcContracts, eq(amcBillingSchedules.amcContractId, amcContracts.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        m: amcBillingSchedules,
        contractNumber: amcContracts.contractNumber,
        customerId: amcContracts.customerId,
        customerName: customers.companyName,
        invoiceNumber: commercialDocuments.documentNumber,
        invoiceStatus: commercialDocuments.status,
        paidAmount: commercialDocuments.paidAmount,
      })
      .from(amcBillingSchedules)
      .innerJoin(amcContracts, eq(amcBillingSchedules.amcContractId, amcContracts.id))
      .innerJoin(customers, eq(amcContracts.customerId, customers.id))
      .leftJoin(
        commercialDocuments,
        eq(amcBillingSchedules.commercialDocumentId, commercialDocuments.id),
      )
      .where(whereClause)
      .orderBy(asc(amcBillingSchedules.dueDate), asc(amcBillingSchedules.milestoneNumber))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.m.id,
        amcContractId: r.m.amcContractId,
        contractNumber: r.contractNumber,
        customerId: r.customerId,
        customerName: r.customerName,
        milestoneNumber: r.m.milestoneNumber,
        milestoneLabel: r.m.milestoneLabel,
        dueDate: r.m.dueDate,
        amountBeforeTax: r.m.amountBeforeTax,
        taxRatePercent: r.m.taxRatePercent,
        taxAmount: r.m.taxAmount,
        totalAmount: r.m.totalAmount,
        status: r.m.status,
        commercialDocumentId: r.m.commercialDocumentId,
        invoiceNumber: r.invoiceNumber ?? null,
        invoiceStatus: r.invoiceStatus ?? null,
        paidAmount: r.paidAmount ?? '0.00',
        notes: r.m.notes,
      })),
    };
  },

  async createBillingMilestone(
    contractId: string,
    input: CreateAmcBillingMilestoneInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [contract] = await tx
        .select({ id: amcContracts.id })
        .from(amcContracts)
        .where(and(eq(amcContracts.id, contractId), isNull(amcContracts.deletedAt)))
        .limit(1);
      if (!contract) throw new NotFoundError('AMC contract not found');

      const [maxRow] = await tx
        .select({ maxNo: sql<number>`coalesce(max(${amcBillingSchedules.milestoneNumber}), 0)::int` })
        .from(amcBillingSchedules)
        .where(eq(amcBillingSchedules.amcContractId, contractId));

      const beforeTax = round2(input.amountBeforeTax);
      const taxAmount = round2((beforeTax * input.taxRatePercent) / 100);
      const totalAmount = round2(beforeTax + taxAmount);

      const [created] = await tx
        .insert(amcBillingSchedules)
        .values({
          amcContractId: contractId,
          milestoneNumber: (maxRow?.maxNo ?? 0) + 1,
          milestoneLabel: input.milestoneLabel,
          dueDate: input.dueDate,
          amountBeforeTax: beforeTax.toFixed(2),
          taxRatePercent: input.taxRatePercent.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          status: 'pending',
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async generateInvoiceFromMilestone(
    milestoneId: string,
    input: GenerateAmcBillingMilestoneInvoiceInput,
    actorUserId: string,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          milestone: amcBillingSchedules,
          contract: amcContracts,
          siteName: sites.siteName,
        })
        .from(amcBillingSchedules)
        .innerJoin(amcContracts, eq(amcBillingSchedules.amcContractId, amcContracts.id))
        .innerJoin(sites, eq(amcContracts.siteId, sites.id))
        .where(eq(amcBillingSchedules.id, milestoneId))
        .limit(1);

      if (!row) throw new NotFoundError('Billing milestone not found');
      if (row.milestone.commercialDocumentId) {
        throw new ConflictError('An invoice has already been generated for this billing milestone');
      }
      if (row.milestone.status === 'cancelled' || row.milestone.status === 'waived') {
        throw new ConflictError(`Cannot invoice a ${row.milestone.status} milestone`);
      }

      const invoiceNumber = await generateNextInvoiceNumber(tx);
      const issueDate = input.issueDate || new Date().toISOString().slice(0, 10);
      const dueDate = input.dueDate || row.milestone.dueDate;
      const status = input.issueImmediately ? 'issued' : 'draft';

      const [doc] = await tx
        .insert(commercialDocuments)
        .values({
          documentNumber: invoiceNumber,
          documentType: 'invoice',
          customerId: row.contract.customerId,
          siteId: row.contract.siteId,
          amcContractId: row.contract.id,
          salesEmployeeId: row.contract.salesOwnerId,
          issueDate,
          dueDate,
          subject: `AMC Invoice — ${row.contract.contractNumber} (${row.milestone.milestoneLabel})`,
          status,
          subtotalAmount: row.milestone.amountBeforeTax,
          taxAmount: row.milestone.taxAmount,
          totalAmount: row.milestone.totalAmount,
          paidAmount: '0.00',
          notes:
            input.notes ||
            `Auto-generated from AMC contract ${row.contract.contractNumber} (${row.siteName})`,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!doc) throw new Error('Failed to create commercial invoice');

      await tx.insert(commercialDocumentItems).values({
        documentId: doc.id,
        description: `${row.contract.contractNumber} — ${row.milestone.milestoneLabel} (${row.siteName})`,
        quantity: '1.00',
        unitPrice: row.milestone.amountBeforeTax,
        taxRatePercent: row.milestone.taxRatePercent,
        lineSubtotal: row.milestone.amountBeforeTax,
        lineTax: row.milestone.taxAmount,
        lineTotal: row.milestone.totalAmount,
      });

      const [updatedMilestone] = await tx
        .update(amcBillingSchedules)
        .set({
          status: 'invoiced',
          commercialDocumentId: doc.id,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(amcBillingSchedules.id, milestoneId))
        .returning();

      return { milestone: updatedMilestone, invoice: doc };
    });
  },

  // -------- Complaint / Breakdown AMC Coverage Checker --------
  async checkComplaintCoverage(query: CheckAmcCoverageQuery): Promise<AmcCoverageCheckResult> {
    const db = getDb();
    const incidentDate = query.incidentDate || new Date().toISOString().slice(0, 10);

    const candidates = await db
      .select()
      .from(amcContracts)
      .where(
        and(
          eq(amcContracts.customerId, query.customerId),
          eq(amcContracts.siteId, query.siteId),
          isNull(amcContracts.deletedAt),
        ),
      )
      .orderBy(desc(amcContracts.endDate));

    let matchedContract = candidates[0] ?? null;

    if (query.elevatorId && candidates.length > 0) {
      const links = await db
        .select({
          amcContractId: amcContractElevators.amcContractId,
        })
        .from(amcContractElevators)
        .where(
          and(
            inArray(amcContractElevators.amcContractId, candidates.map((c) => c.id)),
            eq(amcContractElevators.elevatorId, query.elevatorId),
          ),
        );
      const coveringIds = new Set(links.map((l) => l.amcContractId));
      const covering = candidates.filter((c) => coveringIds.has(c.id));
      matchedContract =
        covering.find(
          (c) => c.status === 'active' && incidentDate >= c.startDate && incidentDate <= c.endDate,
        ) ??
        covering[0] ??
        null;
    } else if (candidates.length > 0) {
      matchedContract =
        candidates.find(
          (c) => c.status === 'active' && incidentDate >= c.startDate && incidentDate <= c.endDate,
        ) ??
        candidates[0]!;
    }

    if (!matchedContract) {
      return evaluateAmcComplaintCoverage({
        contract: null,
        incidentDate,
        usedCalloutsCount: 0,
      });
    }

    const [calloutsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(amcVisits)
      .where(
        and(
          eq(amcVisits.amcContractId, matchedContract.id),
          inArray(amcVisits.visitType, ['breakdown', 'emergency', 'callback']),
          ne(amcVisits.status, 'cancelled'),
        ),
      );

    return evaluateAmcComplaintCoverage({
      contract: matchedContract,
      incidentDate,
      usedCalloutsCount: calloutsRow?.count ?? 0,
    });
  },
};
