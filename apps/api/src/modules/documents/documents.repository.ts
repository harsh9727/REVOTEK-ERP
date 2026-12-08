import { and, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type {
  CommercialDocumentItem,
  CommercialDocumentStatus,
  CommercialDocumentType,
  CreateCommercialDocumentInput,
  ListCommercialDocumentsQuery,
  UpdateCommercialDocumentInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  commercialDocumentItems,
  commercialDocuments,
  customers,
  sites,
} from '../../db/schema/index.js';

const PREFIX_MAP: Record<CommercialDocumentType, string> = {
  estimate: 'EST',
  contract: 'CNT',
  invoice: 'INV',
  receipt: 'RCP',
  work_order: 'WO',
  service_report: 'SR',
};

export function calculateDocumentLineTotals(
  items: CreateCommercialDocumentInput['items'],
): {
  computedItems: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    taxRatePercent: string;
    lineSubtotal: string;
    lineTax: string;
    lineTotal: string;
  }>;
  subtotalAmount: string;
  taxAmount: string;
  totalAmount: string;
} {
  let subtotalCents = 0;
  let taxCents = 0;

  const computedItems = items.map((item) => {
    const qty = Number(item.quantity);
    const rate = Number(item.unitPrice);
    const taxRate = Number(item.taxRatePercent);

    const lineSubCents = Math.round(qty * rate * 100);
    const lineTaxCents = Math.round(lineSubCents * (taxRate / 100));
    const lineTotCents = lineSubCents + lineTaxCents;

    subtotalCents += lineSubCents;
    taxCents += lineTaxCents;

    return {
      description: item.description,
      quantity: qty.toFixed(2),
      unitPrice: rate.toFixed(2),
      taxRatePercent: taxRate.toFixed(2),
      lineSubtotal: (lineSubCents / 100).toFixed(2),
      lineTax: (lineTaxCents / 100).toFixed(2),
      lineTotal: (lineTotCents / 100).toFixed(2),
    };
  });

  return {
    computedItems,
    subtotalAmount: (subtotalCents / 100).toFixed(2),
    taxAmount: (taxCents / 100).toFixed(2),
    totalAmount: ((subtotalCents + taxCents) / 100).toFixed(2),
  };
}

export interface DocumentListScopeFilter {
  userId: string;
  isFullAccess: boolean;
  isTechnicianOnly: boolean;
  ownEmployeeId: string | null;
  allowedCustomerIds: string[] | null;
}

export type CommercialDocumentRecord = CommercialDocumentItem & {
  salesEmployeeId?: string | null;
  createdBy?: string | null;
};

export const documentsRepository = {
  async list(
    query: ListCommercialDocumentsQuery,
    scope?: DocumentListScopeFilter,
  ): Promise<{ items: CommercialDocumentItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(commercialDocuments.deletedAt)];
    if (query.documentType !== 'all') {
      conditions.push(eq(commercialDocuments.documentType, query.documentType));
    }
    if (query.status !== 'all') {
      conditions.push(eq(commercialDocuments.status, query.status));
    }
    if (query.customerId) {
      conditions.push(eq(commercialDocuments.customerId, query.customerId));
    }
    if (query.issueFrom) {
      conditions.push(gte(commercialDocuments.issueDate, query.issueFrom));
    }
    if (query.issueTo) {
      conditions.push(lte(commercialDocuments.issueDate, query.issueTo));
    }
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(commercialDocuments.documentNumber, pattern),
        ilike(commercialDocuments.subject, pattern),
        ilike(customers.companyName, pattern),
      );
      if (cond) conditions.push(cond);
    }

    if (scope && !scope.isFullAccess) {
      if (scope.isTechnicianOnly) {
        conditions.push(inArray(commercialDocuments.documentType, ['work_order', 'service_report']));
        const techOr: SQL[] = [eq(commercialDocuments.createdBy, scope.userId)];
        if (scope.allowedCustomerIds && scope.allowedCustomerIds.length > 0) {
          techOr.push(inArray(commercialDocuments.customerId, scope.allowedCustomerIds));
        }
        conditions.push(or(...techOr)!);
      } else {
        const accessOr: SQL[] = [
          eq(commercialDocuments.createdBy, scope.userId),
          eq(customers.createdBy, scope.userId),
        ];
        if (scope.ownEmployeeId) {
          accessOr.push(eq(commercialDocuments.salesEmployeeId, scope.ownEmployeeId));
          accessOr.push(eq(customers.accountManagerEmployeeId, scope.ownEmployeeId));
        }
        if (scope.allowedCustomerIds && scope.allowedCustomerIds.length > 0) {
          accessOr.push(inArray(commercialDocuments.customerId, scope.allowedCustomerIds));
        }
        conditions.push(or(...accessOr)!);
      }
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        id: commercialDocuments.id,
        documentNumber: commercialDocuments.documentNumber,
        documentType: commercialDocuments.documentType,
        customerId: commercialDocuments.customerId,
        customerName: customers.companyName,
        siteId: commercialDocuments.siteId,
        siteName: sites.siteName,
        leadId: commercialDocuments.leadId,
        enquiryId: commercialDocuments.enquiryId,
        opportunityId: commercialDocuments.opportunityId,
        amcOpportunityId: commercialDocuments.amcOpportunityId,
        amcContractId: commercialDocuments.amcContractId,
        salesEmployeeId: commercialDocuments.salesEmployeeId,
        issueDate: commercialDocuments.issueDate,
        dueDate: commercialDocuments.dueDate,
        validUntil: commercialDocuments.validUntil,
        subject: commercialDocuments.subject,
        status: commercialDocuments.status,
        subtotalAmount: commercialDocuments.subtotalAmount,
        taxAmount: commercialDocuments.taxAmount,
        totalAmount: commercialDocuments.totalAmount,
        paidAmount: commercialDocuments.paidAmount,
        notes: commercialDocuments.notes,
        createdAt: commercialDocuments.createdAt,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .leftJoin(sites, eq(commercialDocuments.siteId, sites.id))
      .where(whereClause)
      .orderBy(desc(commercialDocuments.issueDate), desc(commercialDocuments.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const docIds = rows.map((r) => r.id);
    const itemRows = await db
      .select()
      .from(commercialDocumentItems)
      .where(inArray(commercialDocumentItems.documentId, docIds));

    const itemsMap = new Map<string, CommercialDocumentItem['items']>();
    for (const row of itemRows) {
      const list = itemsMap.get(row.documentId) ?? [];
      list.push({
        id: row.id,
        description: row.description,
        quantity: row.quantity,
        unitPrice: row.unitPrice,
        taxRatePercent: row.taxRatePercent,
        lineSubtotal: row.lineSubtotal,
        lineTax: row.lineTax,
        lineTotal: row.lineTotal,
      });
      itemsMap.set(row.documentId, list);
    }

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        siteName: r.siteName ?? null,
        items: itemsMap.get(r.id) ?? [],
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findById(id: string): Promise<CommercialDocumentRecord | null> {
    const db = getDb();
    const [row] = await db
      .select({
        id: commercialDocuments.id,
        documentNumber: commercialDocuments.documentNumber,
        documentType: commercialDocuments.documentType,
        customerId: commercialDocuments.customerId,
        customerName: customers.companyName,
        siteId: commercialDocuments.siteId,
        siteName: sites.siteName,
        leadId: commercialDocuments.leadId,
        enquiryId: commercialDocuments.enquiryId,
        opportunityId: commercialDocuments.opportunityId,
        amcOpportunityId: commercialDocuments.amcOpportunityId,
        amcContractId: commercialDocuments.amcContractId,
        salesEmployeeId: commercialDocuments.salesEmployeeId,
        createdBy: commercialDocuments.createdBy,
        issueDate: commercialDocuments.issueDate,
        dueDate: commercialDocuments.dueDate,
        validUntil: commercialDocuments.validUntil,
        subject: commercialDocuments.subject,
        status: commercialDocuments.status,
        subtotalAmount: commercialDocuments.subtotalAmount,
        taxAmount: commercialDocuments.taxAmount,
        totalAmount: commercialDocuments.totalAmount,
        paidAmount: commercialDocuments.paidAmount,
        notes: commercialDocuments.notes,
        createdAt: commercialDocuments.createdAt,
      })
      .from(commercialDocuments)
      .innerJoin(customers, eq(commercialDocuments.customerId, customers.id))
      .leftJoin(sites, eq(commercialDocuments.siteId, sites.id))
      .where(and(eq(commercialDocuments.id, id), isNull(commercialDocuments.deletedAt)))
      .limit(1);

    if (!row) return null;
    const items = await db
      .select()
      .from(commercialDocumentItems)
      .where(eq(commercialDocumentItems.documentId, id));

    return {
      ...row,
      siteName: row.siteName ?? null,
      items: items.map((i) => ({
        id: i.id,
        description: i.description,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        taxRatePercent: i.taxRatePercent,
        lineSubtotal: i.lineSubtotal,
        lineTax: i.lineTax,
        lineTotal: i.lineTotal,
      })),
      createdAt: row.createdAt.toISOString(),
    };
  },

  async createDocumentTransaction(
    input: CreateCommercialDocumentInput,
    actorUserId: string,
  ): Promise<string> {
    const db = getDb();
    const totals = calculateDocumentLineTotals(input.items);

    return db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(72849101)`);
      const prefix = PREFIX_MAP[input.documentType];
      const existingNums = await tx
        .select({ num: commercialDocuments.documentNumber })
        .from(commercialDocuments)
        .where(eq(commercialDocuments.documentType, input.documentType));

      let maxSeq = 0;
      const prefixDash = `${prefix}-`;
      for (const row of existingNums) {
        if (row.num.startsWith(prefixDash)) {
          const parsed = Number.parseInt(row.num.slice(prefixDash.length), 10);
          if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
        }
      }
      const documentNumber = `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(commercialDocuments)
        .values({
          documentNumber,
          documentType: input.documentType,
          customerId: input.customerId,
          siteId: input.siteId ?? null,
          leadId: input.leadId ?? null,
          enquiryId: input.enquiryId ?? null,
          opportunityId: input.opportunityId ?? null,
          amcOpportunityId: input.amcOpportunityId ?? null,
          amcContractId: input.amcContractId ?? null,
          salesEmployeeId: input.salesEmployeeId ?? null,
          issueDate: input.issueDate,
          dueDate: input.dueDate || null,
          validUntil: input.validUntil || null,
          subject: input.subject,
          status: 'draft',
          subtotalAmount: totals.subtotalAmount,
          taxAmount: totals.taxAmount,
          totalAmount: totals.totalAmount,
          notes: input.notes || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning({ id: commercialDocuments.id });

      if (!created) throw new Error('Failed to create commercial document');

      await tx.insert(commercialDocumentItems).values(
        totals.computedItems.map((item) => ({
          documentId: created.id,
          ...item,
        })),
      );

      return created.id;
    });
  },

  async updateDraftTransaction(
    id: string,
    input: UpdateCommercialDocumentInput,
    actorUserId: string,
  ): Promise<void> {
    const db = getDb();
    await db.transaction(async (tx) => {
      const patch: Record<string, unknown> = {
        updatedBy: actorUserId,
        updatedAt: new Date(),
      };
      if (input.customerId !== undefined) patch.customerId = input.customerId;
      if (input.siteId !== undefined) patch.siteId = input.siteId ?? null;
      if (input.issueDate !== undefined) patch.issueDate = input.issueDate;
      if (input.dueDate !== undefined) patch.dueDate = input.dueDate || null;
      if (input.validUntil !== undefined) patch.validUntil = input.validUntil || null;
      if (input.subject !== undefined) patch.subject = input.subject;
      if (input.notes !== undefined) patch.notes = input.notes || null;

      if (input.items && input.items.length > 0) {
        const totals = calculateDocumentLineTotals(input.items);
        patch.subtotalAmount = totals.subtotalAmount;
        patch.taxAmount = totals.taxAmount;
        patch.totalAmount = totals.totalAmount;
        await tx.delete(commercialDocumentItems).where(eq(commercialDocumentItems.documentId, id));
        await tx.insert(commercialDocumentItems).values(
          totals.computedItems.map((item) => ({
            documentId: id,
            ...item,
          })),
        );
      }

      await tx.update(commercialDocuments).set(patch).where(eq(commercialDocuments.id, id));
    });
  },

  async updateStatus(
    id: string,
    status: CommercialDocumentStatus,
    actorUserId: string,
  ): Promise<void> {
    const db = getDb();
    await db
      .update(commercialDocuments)
      .set({
        status,
        ...(status === 'approved' || status === 'issued'
          ? { approvedByUserId: actorUserId, approvedAt: new Date() }
          : {}),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(commercialDocuments.id, id));
  },
};
