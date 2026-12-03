import { and, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  ChangeCustomerStatusInput,
  CreateCustomerAddressInput,
  CreateCustomerDocumentInput,
  CustomerActivityItem,
  CustomerAddressItem,
  CustomerBulkOperationInput,
  CustomerDocumentItem,
  ListCustomerSubResourceQuery,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customerActivityLogs,
  customerAddresses,
  customerContacts,
  customerDocuments,
  customers,
  customerStatusHistory,
  mediaAssets,
  sites,
  users,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import {
  canAccessCustomerRecord,
  type CustomerAccessScope,
  recordCustomerActivity,
} from './customers.scope.js';

export const customersOpsRepository = {
  async listAddresses(customerId: string): Promise<CustomerAddressItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(customerAddresses)
      .where(eq(customerAddresses.customerId, customerId))
      .orderBy(desc(customerAddresses.isPrimary), customerAddresses.addressType);
    return rows.map((r) => ({
      id: r.id,
      customerId: r.customerId,
      addressType: r.addressType,
      addressLine1: r.addressLine1,
      addressLine2: r.addressLine2,
      area: r.area,
      city: r.city,
      district: r.district,
      state: r.state,
      postalCode: r.postalCode,
      country: r.country,
      isPrimary: r.isPrimary,
    }));
  },

  async createAddress(input: CreateCustomerAddressInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.isPrimary) {
        await tx
          .update(customerAddresses)
          .set({ isPrimary: false, updatedBy: actorUserId, updatedAt: new Date() })
          .where(
            and(
              eq(customerAddresses.customerId, input.customerId),
              eq(customerAddresses.addressType, input.addressType),
            ),
          );
      }
      const [created] = await tx
        .insert(customerAddresses)
        .values({
          customerId: input.customerId,
          addressType: input.addressType,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2 || null,
          area: input.area || null,
          city: input.city,
          district: input.district || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          country: input.country || 'India',
          isPrimary: input.isPrimary,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId: input.customerId,
        entityType: 'customer_address',
        entityId: created?.id ?? null,
        action: 'address.added',
        newValue: { addressType: input.addressType, city: input.city },
        remarks: `Added ${input.addressType} address (${input.city})`,
        actorUserId,
      });

      return created;
    });
  },

  async changeStatus(
    customerId: string,
    input: ChangeCustomerStatusInput,
    actorUserId: string,
    scope: CustomerAccessScope,
  ) {
    if (input.status === 'blacklisted' && !scope.canBlacklist) {
      throw new ForbiddenError('Only authorized managers/admins can blacklist a customer.');
    }
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), isNull(customers.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Customer not found');

      if (!canAccessCustomerRecord(scope, existing)) {
        throw new ForbiddenError('You do not have permission to update this customer.');
      }

      const previousStatus = existing.customerStatus;
      const isActive =
        input.status === 'active' || input.status === 'potential'
          ? true
          : input.status === 'inactive' || input.status === 'blacklisted'
            ? false
            : existing.isActive;

      const [updated] = await tx
        .update(customers)
        .set({
          customerStatus: input.status,
          isActive,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, customerId))
        .returning();

      await tx.insert(customerStatusHistory).values({
        customerId,
        previousStatus,
        newStatus: input.status,
        reason: input.reason || null,
        changedByUserId: actorUserId,
      });

      await tx.insert(customerActivityLogs).values({
        customerId,
        entityType: 'customer',
        entityId: customerId,
        action: 'customer.status_changed',
        previousValue: { status: previousStatus },
        newValue: { status: input.status },
        remarks: input.reason || `Status changed from ${previousStatus} to ${input.status}`,
        actorUserId,
      });

      return { previousStatus, updated };
    });
  },

  async archiveCustomer(customerId: string, reason: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, customerId), isNull(customers.deletedAt)))
        .limit(1);
      if (!existing) throw new NotFoundError('Customer not found');

      const [updated] = await tx
        .update(customers)
        .set({
          isArchived: true,
          isActive: false,
          archivedAt: new Date(),
          archivedBy: actorUserId,
          archiveReason: reason,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, customerId))
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId,
        entityType: 'customer',
        entityId: customerId,
        action: 'customer.archived',
        previousValue: { isArchived: existing.isArchived, isActive: existing.isActive },
        newValue: { isArchived: true, isActive: false },
        remarks: reason,
        actorUserId,
      });

      return updated;
    });
  },

  async restoreCustomer(customerId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, customerId))
        .limit(1);
      if (!existing) throw new NotFoundError('Customer not found');

      const [updated] = await tx
        .update(customers)
        .set({
          isArchived: false,
          isActive: true,
          archivedAt: null,
          archivedBy: null,
          archiveReason: null,
          deletedAt: null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customers.id, customerId))
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId,
        entityType: 'customer',
        entityId: customerId,
        action: 'customer.restored',
        previousValue: { isArchived: existing.isArchived },
        newValue: { isArchived: false, isActive: true },
        remarks: 'Customer account restored',
        actorUserId,
      });

      return updated;
    });
  },

  async archiveSite(siteId: string, actorUserId: string) {
    const db = getDb();
    const [existing] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
    if (!existing) throw new NotFoundError('Site not found');
    const [updated] = await db
      .update(sites)
      .set({
        isArchived: true,
        isActive: false,
        archivedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(sites.id, siteId))
      .returning();
    await recordCustomerActivity({
      customerId: existing.customerId,
      entityType: 'site',
      entityId: siteId,
      action: 'site.archived',
      remarks: `Site ${existing.siteCode} (${existing.siteName}) archived`,
      actorUserId,
    });
    return updated;
  },

  async restoreSite(siteId: string, actorUserId: string) {
    const db = getDb();
    const [existing] = await db.select().from(sites).where(eq(sites.id, siteId)).limit(1);
    if (!existing) throw new NotFoundError('Site not found');
    const [updated] = await db
      .update(sites)
      .set({
        isArchived: false,
        isActive: true,
        archivedAt: null,
        deletedAt: null,
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(sites.id, siteId))
      .returning();
    await recordCustomerActivity({
      customerId: existing.customerId,
      entityType: 'site',
      entityId: siteId,
      action: 'site.restored',
      remarks: `Site ${existing.siteCode} (${existing.siteName}) restored`,
      actorUserId,
    });
    return updated;
  },

  async archiveContact(contactId: string, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(customerContacts)
      .where(eq(customerContacts.id, contactId))
      .limit(1);
    if (!existing) throw new NotFoundError('Contact not found');
    if (existing.isPrimary) {
      throw new ConflictError('Set another contact as primary before archiving the primary contact.');
    }
    const [updated] = await db
      .update(customerContacts)
      .set({
        isArchived: true,
        isActive: false,
        archivedAt: new Date(),
        updatedBy: actorUserId,
        updatedAt: new Date(),
      })
      .where(eq(customerContacts.id, contactId))
      .returning();
    await recordCustomerActivity({
      customerId: existing.customerId,
      entityType: 'customer_contact',
      entityId: contactId,
      action: 'contact.archived',
      remarks: `Contact ${existing.fullName} archived`,
      actorUserId,
    });
    return updated;
  },

  async setPrimaryContact(contactId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(customerContacts)
        .where(eq(customerContacts.id, contactId))
        .limit(1);
      if (!existing) throw new NotFoundError('Contact not found');

      await tx
        .update(customerContacts)
        .set({ isPrimary: false, updatedBy: actorUserId, updatedAt: new Date() })
        .where(eq(customerContacts.customerId, existing.customerId));

      const [updated] = await tx
        .update(customerContacts)
        .set({
          isPrimary: true,
          isActive: true,
          isArchived: false,
          archivedAt: null,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(customerContacts.id, contactId))
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId: existing.customerId,
        entityType: 'customer_contact',
        entityId: contactId,
        action: 'contact.set_primary',
        remarks: `Set ${existing.fullName} as primary contact`,
        actorUserId,
      });

      return updated;
    });
  },

  async listDocuments(
    query: ListCustomerSubResourceQuery,
    scope: CustomerAccessScope,
  ): Promise<{ items: CustomerDocumentItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(customers.deletedAt)];
    if (query.customerId) conds.push(eq(customerDocuments.customerId, query.customerId));
    if (query.siteId) conds.push(eq(customerDocuments.siteId, query.siteId));
    if (query.elevatorId) conds.push(eq(customerDocuments.elevatorId, query.elevatorId));
    if (query.category && query.category !== 'all') {
      conds.push(sql`${customerDocuments.category} = ${query.category}`);
    }
    if (query.status && query.status !== 'all') {
      conds.push(sql`${customerDocuments.status} = ${query.status}`);
    }
    if (!scope.canViewConfidentialDocs) {
      conds.push(eq(customerDocuments.isConfidential, false));
    }
    if (scope.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(customerDocuments.customerId, ids));
    }
    if (query.search?.trim()) {
      const pattern = `%${query.search.trim()}%`;
      const c = or(
        ilike(customerDocuments.documentCode, pattern),
        ilike(customerDocuments.documentName, pattern),
        ilike(customers.companyName, pattern),
      );
      if (c) conds.push(c);
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerDocuments)
      .innerJoin(customers, eq(customerDocuments.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        doc: customerDocuments,
        customerName: customers.companyName,
        siteName: sites.siteName,
        originalFilename: mediaAssets.originalFilename,
        mimeType: mediaAssets.mimeType,
        bytes: mediaAssets.bytes,
        uploadedByName: users.fullName,
      })
      .from(customerDocuments)
      .innerJoin(customers, eq(customerDocuments.customerId, customers.id))
      .leftJoin(sites, eq(customerDocuments.siteId, sites.id))
      .innerJoin(mediaAssets, eq(customerDocuments.mediaAssetId, mediaAssets.id))
      .leftJoin(users, eq(customerDocuments.createdBy, users.id))
      .where(whereClause)
      .orderBy(desc(customerDocuments.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.doc.id,
        documentCode: r.doc.documentCode,
        customerId: r.doc.customerId,
        customerName: r.customerName,
        siteId: r.doc.siteId,
        siteName: r.siteName ?? null,
        elevatorId: r.doc.elevatorId,
        mediaAssetId: r.doc.mediaAssetId,
        category: r.doc.category,
        documentName: r.doc.documentName,
        originalFilename: r.originalFilename,
        mimeType: r.mimeType,
        bytes: r.bytes,
        expiryDate: r.doc.expiryDate,
        status: r.doc.status,
        isConfidential: r.doc.isConfidential,
        remarks: r.doc.remarks,
        uploadedByName: r.uploadedByName ?? null,
        createdAt: r.doc.createdAt.toISOString(),
      })),
    };
  },

  async createDocument(input: CreateCustomerDocumentInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [asset] = await tx
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(and(eq(mediaAssets.id, input.mediaAssetId), isNull(mediaAssets.deletedAt)))
        .limit(1);
      if (!asset) throw new NotFoundError('Uploaded media asset not found.');

      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(customerDocuments);
      const documentCode = `CDOC-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(customerDocuments)
        .values({
          documentCode,
          customerId: input.customerId,
          siteId: input.siteId || null,
          elevatorId: input.elevatorId || null,
          mediaAssetId: input.mediaAssetId,
          category: input.category,
          documentName: input.documentName,
          expiryDate: input.expiryDate || null,
          status: input.status,
          isConfidential: input.isConfidential,
          remarks: input.remarks || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId: input.customerId,
        entityType: 'customer_document',
        entityId: created?.id ?? null,
        action: 'document.uploaded',
        newValue: { documentCode, category: input.category, documentName: input.documentName },
        remarks: `Uploaded ${input.category} document: ${input.documentName}`,
        actorUserId,
      });

      return created;
    });
  },

  async archiveDocument(docId: string, actorUserId: string) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(customerDocuments)
      .where(eq(customerDocuments.id, docId))
      .limit(1);
    if (!existing) throw new NotFoundError('Customer document not found');
    const [updated] = await db
      .update(customerDocuments)
      .set({ status: 'archived', updatedBy: actorUserId, updatedAt: new Date() })
      .where(eq(customerDocuments.id, docId))
      .returning();
    await recordCustomerActivity({
      customerId: existing.customerId,
      entityType: 'customer_document',
      entityId: docId,
      action: 'document.archived',
      remarks: `Archived document ${existing.documentCode}`,
      actorUserId,
    });
    return updated;
  },

  async listActivityLogs(
    query: ListCustomerSubResourceQuery,
    scope: CustomerAccessScope,
  ): Promise<{ items: CustomerActivityItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [];
    if (query.customerId) conds.push(eq(customerActivityLogs.customerId, query.customerId));
    if (scope.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(customerActivityLogs.customerId, ids));
    }
    if (query.search?.trim()) {
      const pattern = `%${query.search.trim()}%`;
      const c = or(
        ilike(customerActivityLogs.action, pattern),
        ilike(customerActivityLogs.remarks, pattern),
        ilike(customers.companyName, pattern),
      );
      if (c) conds.push(c);
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerActivityLogs)
      .innerJoin(customers, eq(customerActivityLogs.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select({
        log: customerActivityLogs,
        customerName: customers.companyName,
        actorName: users.fullName,
      })
      .from(customerActivityLogs)
      .innerJoin(customers, eq(customerActivityLogs.customerId, customers.id))
      .leftJoin(users, eq(customerActivityLogs.actorUserId, users.id))
      .where(whereClause)
      .orderBy(desc(customerActivityLogs.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.log.id,
        customerId: r.log.customerId,
        customerName: r.customerName,
        entityType: r.log.entityType,
        entityId: r.log.entityId,
        action: r.log.action,
        actorName: r.actorName ?? null,
        remarks: r.log.remarks ?? null,
        createdAt: r.log.createdAt.toISOString(),
      })),
    };
  },

  async executeBulkOperation(
    input: CustomerBulkOperationInput,
    scope: CustomerAccessScope,
    actorUserId: string,
  ) {
    if (input.action === 'update_status' && !input.status) {
      throw new BadRequestError('Target customer status is required for bulk status update.');
    }
    if (input.action === 'update_status' && input.status === 'blacklisted' && !scope.canBlacklist) {
      throw new ForbiddenError('Only authorized managers/admins can blacklist customers.');
    }
    if (input.action === 'assign_manager' && !input.accountManagerEmployeeId) {
      throw new BadRequestError('Select an account manager to assign.');
    }

    const db = getDb();
    const targetRows = await db
      .select()
      .from(customers)
      .where(inArray(customers.id, input.customerIds));
    const map = new Map(targetRows.map((c) => [c.id, c]));

    const succeededIds: string[] = [];
    const skipped: Array<{ id: string; reason: string }> = [];

    await db.transaction(async (tx) => {
      for (const id of input.customerIds) {
        const cust = map.get(id);
        if (!cust) {
          skipped.push({ id, reason: 'Not found' });
          continue;
        }
        if (!canAccessCustomerRecord(scope, cust)) {
          skipped.push({ id, reason: 'Access denied' });
          continue;
        }

        if (input.action === 'archive') {
          await tx
            .update(customers)
            .set({
              isArchived: true,
              isActive: false,
              archivedAt: new Date(),
              archivedBy: actorUserId,
              archiveReason: input.reason || 'Bulk archived',
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, id));
        } else if (input.action === 'restore') {
          await tx
            .update(customers)
            .set({
              isArchived: false,
              isActive: true,
              archivedAt: null,
              archivedBy: null,
              archiveReason: null,
              deletedAt: null,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, id));
        } else if (input.action === 'update_status' && input.status) {
          await tx
            .update(customers)
            .set({
              customerStatus: input.status,
              isActive: input.status === 'active' || input.status === 'potential',
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, id));
          await tx.insert(customerStatusHistory).values({
            customerId: id,
            previousStatus: cust.customerStatus,
            newStatus: input.status,
            reason: input.reason || 'Bulk status update',
            changedByUserId: actorUserId,
          });
        } else if (input.action === 'assign_manager') {
          await tx
            .update(customers)
            .set({
              accountManagerEmployeeId: input.accountManagerEmployeeId || null,
              updatedBy: actorUserId,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, id));
        }

        await tx.insert(customerActivityLogs).values({
          customerId: id,
          entityType: 'customer',
          entityId: id,
          action: `customer.bulk_${input.action}`,
          remarks: input.reason || `Bulk ${input.action} applied`,
          actorUserId,
        });
        succeededIds.push(id);
      }
    });

    return {
      action: input.action,
      requestedCount: input.customerIds.length,
      succeededCount: succeededIds.length,
      skippedCount: skipped.length,
      succeededIds,
      skipped,
    };
  },
};
