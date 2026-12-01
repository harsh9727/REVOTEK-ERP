import { and, asc, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import type {
  CreateCustomerContactInput,
  CreateCustomerInput,
  CreateElevatorInput,
  CreateServiceHistoryInput,
  CreateSiteInput,
  CustomerContactItem,
  CustomerItem,
  ElevatorItem,
  ElevatorServiceHistoryItem,
  ListCustomersQuery,
  SiteItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  customerContacts,
  customers,
  elevatorServiceHistory,
  elevators,
  employees,
  leads,
  sites,
} from '../../db/schema/index.js';

export const customersRepository = {
  async listCustomers(
    query: ListCustomersQuery,
  ): Promise<{ items: CustomerItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(customers.deletedAt)];
    if (query.customerType !== 'all') {
      conditions.push(eq(customers.customerType, query.customerType));
    }
    if (query.isActive === 'true') conditions.push(eq(customers.isActive, true));
    if (query.isActive === 'false') conditions.push(eq(customers.isActive, false));
    if (query.city?.trim()) conditions.push(ilike(customers.city, `%${query.city.trim()}%`));
    if (query.search) {
      const pattern = `%${query.search}%`;
      const cond = or(
        ilike(customers.customerCode, pattern),
        ilike(customers.companyName, pattern),
        ilike(customers.primaryPhone, pattern),
        ilike(customers.email, pattern),
        ilike(customers.gstin, pattern),
        ilike(customers.city, pattern),
      );
      if (cond) conditions.push(cond);
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customers)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const rows = await db
      .select()
      .from(customers)
      .where(whereClause)
      .orderBy(desc(customers.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const siteCounts = await db
      .select({ customerId: sites.customerId, count: sql<number>`count(*)::int` })
      .from(sites)
      .where(isNull(sites.deletedAt))
      .groupBy(sites.customerId);

    const elevatorCounts = await db
      .select({ customerId: sites.customerId, count: sql<number>`count(${elevators.id})::int` })
      .from(sites)
      .innerJoin(elevators, and(eq(elevators.siteId, sites.id), isNull(elevators.deletedAt)))
      .where(isNull(sites.deletedAt))
      .groupBy(sites.customerId);

    const siteMap = new Map(siteCounts.map((s) => [s.customerId, s.count]));
    const elevMap = new Map(elevatorCounts.map((e) => [e.customerId, e.count]));

    return {
      totalItems,
      items: rows.map((r) => ({
        id: r.id,
        customerCode: r.customerCode,
        companyName: r.companyName,
        customerType: r.customerType,
        gstin: r.gstin,
        primaryPhone: r.primaryPhone,
        email: r.email,
        city: r.city,
        state: r.state,
        isActive: r.isActive,
        sitesCount: siteMap.get(r.id) ?? 0,
        elevatorsCount: elevMap.get(r.id) ?? 0,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  },

  async findCustomerById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.id, id), isNull(customers.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async findCustomerByPhone(phone: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.primaryPhone, phone), isNull(customers.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createCustomer(input: CreateCustomerInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(customers);
      const customerCode = `CUST-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(customers)
        .values({
          customerCode,
          companyName: input.companyName,
          customerType: input.customerType,
          gstin: input.gstin || null,
          primaryPhone: input.primaryPhone,
          email: input.email || null,
          billingAddress: input.billingAddress || null,
          city: input.city || null,
          state: input.state || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async convertLeadToCustomerTransaction(leadId: string, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [lead] = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
        .limit(1);
      if (!lead) return { status: 'not_found' as const };
      if (lead.convertedCustomerId) return { status: 'already_converted' as const };

      const [custCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(customers);
      const customerCode = `CUST-${String((custCount?.count ?? 0) + 1).padStart(4, '0')}`;

      const [customer] = await tx
        .insert(customers)
        .values({
          customerCode,
          companyName: lead.companyName || lead.contactName,
          customerType: 'commercial',
          primaryPhone: lead.phone,
          email: lead.email,
          city: lead.city,
          sourceLeadId: lead.id,
          isActive: true,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (!customer) throw new Error('Failed to create customer from lead');

      await tx.insert(customerContacts).values({
        customerId: customer.id,
        fullName: lead.contactName,
        phone: lead.phone,
        email: lead.email,
        isPrimary: true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      if (lead.buildingName) {
        const [siteCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(sites);
        const siteCode = `SITE-${String((siteCount?.count ?? 0) + 1).padStart(4, '0')}`;
        await tx.insert(sites).values({
          siteCode,
          customerId: customer.id,
          siteName: lead.buildingName,
          address: lead.city || 'Address pending',
          city: lead.city || 'City pending',
          floorsCount: 5,
          isActive: true,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      await tx
        .update(leads)
        .set({
          stage: 'won',
          convertedCustomerId: customer.id,
          convertedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(leads.id, lead.id));

      return { status: 'converted' as const, customer };
    });
  },

  async listContacts(): Promise<CustomerContactItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: customerContacts.id,
        customerId: customerContacts.customerId,
        customerName: customers.companyName,
        fullName: customerContacts.fullName,
        designation: customerContacts.designation,
        phone: customerContacts.phone,
        email: customerContacts.email,
        isPrimary: customerContacts.isPrimary,
      })
      .from(customerContacts)
      .innerJoin(customers, eq(customerContacts.customerId, customers.id))
      .orderBy(asc(customerContacts.fullName));
    return rows;
  },

  async createContact(input: CreateCustomerContactInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(customerContacts)
      .values({
        customerId: input.customerId,
        fullName: input.fullName,
        designation: input.designation || null,
        phone: input.phone,
        email: input.email || null,
        isPrimary: input.isPrimary,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },

  async listSites(): Promise<SiteItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: sites.id,
        siteCode: sites.siteCode,
        customerId: sites.customerId,
        customerName: customers.companyName,
        siteName: sites.siteName,
        address: sites.address,
        city: sites.city,
        floorsCount: sites.floorsCount,
        isActive: sites.isActive,
      })
      .from(sites)
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(isNull(sites.deletedAt))
      .orderBy(asc(sites.siteName));

    const elevCounts = await db
      .select({ siteId: elevators.siteId, count: sql<number>`count(*)::int` })
      .from(elevators)
      .where(isNull(elevators.deletedAt))
      .groupBy(elevators.siteId);
    const map = new Map(elevCounts.map((e) => [e.siteId, e.count]));

    return rows.map((r) => ({ ...r, elevatorsCount: map.get(r.id) ?? 0 }));
  },

  async findSiteById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(sites)
      .where(and(eq(sites.id, id), isNull(sites.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createSite(input: CreateSiteInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(sites);
      const siteCode = `SITE-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(sites)
        .values({
          siteCode,
          customerId: input.customerId,
          siteName: input.siteName,
          address: input.address,
          city: input.city,
          state: input.state || null,
          postalCode: input.postalCode || null,
          floorsCount: input.floorsCount,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listElevators(): Promise<ElevatorItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: elevators.id,
        elevatorCode: elevators.elevatorCode,
        siteId: elevators.siteId,
        siteName: sites.siteName,
        customerName: customers.companyName,
        elevatorName: elevators.elevatorName,
        serialNumber: elevators.serialNumber,
        makeModel: elevators.makeModel,
        elevatorType: elevators.elevatorType,
        driveType: elevators.driveType,
        capacityKg: elevators.capacityKg,
        stopsCount: elevators.stopsCount,
        installationDate: elevators.installationDate,
        warrantyExpiryDate: elevators.warrantyExpiryDate,
        status: elevators.status,
      })
      .from(elevators)
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(isNull(elevators.deletedAt))
      .orderBy(asc(elevators.elevatorCode));
    return rows;
  },

  async findElevatorById(id: string) {
    const db = getDb();
    const [row] = await db
      .select()
      .from(elevators)
      .where(and(eq(elevators.id, id), isNull(elevators.deletedAt)))
      .limit(1);
    return row ?? null;
  },

  async createElevator(input: CreateElevatorInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(elevators);
      const elevatorCode = `ELV-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const [created] = await tx
        .insert(elevators)
        .values({
          elevatorCode,
          siteId: input.siteId,
          elevatorName: input.elevatorName,
          serialNumber: input.serialNumber || null,
          makeModel: input.makeModel,
          elevatorType: input.elevatorType,
          driveType: input.driveType,
          capacityKg: input.capacityKg,
          stopsCount: input.stopsCount,
          installationDate: input.installationDate || null,
          warrantyExpiryDate: input.warrantyExpiryDate || null,
          status: input.status,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async listServiceHistory(): Promise<ElevatorServiceHistoryItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: elevatorServiceHistory.id,
        elevatorId: elevatorServiceHistory.elevatorId,
        elevatorCode: elevators.elevatorCode,
        elevatorName: elevators.elevatorName,
        siteName: sites.siteName,
        serviceDate: elevatorServiceHistory.serviceDate,
        serviceType: elevatorServiceHistory.serviceType,
        technicianName: employees.fullName,
        summary: elevatorServiceHistory.summary,
        partsReplaced: elevatorServiceHistory.partsReplaced,
      })
      .from(elevatorServiceHistory)
      .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .leftJoin(employees, eq(elevatorServiceHistory.technicianEmployeeId, employees.id))
      .orderBy(desc(elevatorServiceHistory.serviceDate));

    return rows.map((r) => ({ ...r, technicianName: r.technicianName ?? null }));
  },

  async createServiceHistory(input: CreateServiceHistoryInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(elevatorServiceHistory)
      .values({
        elevatorId: input.elevatorId,
        serviceDate: input.serviceDate,
        serviceType: input.serviceType,
        technicianEmployeeId: input.technicianEmployeeId ?? null,
        summary: input.summary,
        partsReplaced: input.partsReplaced || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();
    return created;
  },
};
