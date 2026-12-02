import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import {
  PIPELINE_STAGE_PROBABILITY,
  type ConvertLeadOptionsInput,
  type CreateCustomerContactInput,
  type CreateCustomerInput,
  type CreateElevatorInput,
  type CreateServiceHistoryInput,
  type CreateSiteInput,
  type Customer360Profile,
  type CustomerContactItem,
  type CustomerItem,
  type ElevatorItem,
  type ElevatorServiceHistoryItem,
  type ListCustomersQuery,
  type SiteItem,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  amcContractElevators,
  amcContracts,
  auditLogs,
  commercialDocuments,
  crmActivityLogs,
  crmCommunications,
  crmEnquiries,
  crmOpportunities,
  crmOpportunityHistory,
  customerContacts,
  customerPayments,
  customers,
  elevatorServiceHistory,
  elevators,
  employees,
  leadFollowUps,
  leads,
  serviceComplaints,
  sites,
  tasks,
  users,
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
      .select({
        customer: customers,
        accountManagerName: employees.fullName,
      })
      .from(customers)
      .leftJoin(employees, eq(customers.accountManagerEmployeeId, employees.id))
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
      items: rows.map(({ customer: r, accountManagerName }) => ({
        id: r.id,
        customerCode: r.customerCode,
        companyName: r.companyName,
        customerType: r.customerType,
        customerStatus: r.customerStatus,
        gstin: r.gstin,
        pan: r.pan,
        primaryPhone: r.primaryPhone,
        alternatePhone: r.alternatePhone,
        whatsappNumber: r.whatsappNumber,
        email: r.email,
        billingAddress: r.billingAddress,
        communicationAddress: r.communicationAddress,
        city: r.city,
        state: r.state,
        postalCode: r.postalCode,
        accountManagerEmployeeId: r.accountManagerEmployeeId,
        accountManagerName: accountManagerName ?? null,
        customerSource: r.customerSource,
        notes: r.notes,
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
          customerStatus: input.customerStatus ?? (input.isActive ? 'active' : 'inactive'),
          gstin: input.gstin || null,
          pan: input.pan || null,
          primaryPhone: input.primaryPhone,
          alternatePhone: input.alternatePhone || null,
          whatsappNumber: input.whatsappNumber || null,
          email: input.email || null,
          billingAddress: input.billingAddress || null,
          communicationAddress: input.communicationAddress || null,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          accountManagerEmployeeId: input.accountManagerEmployeeId ?? null,
          customerSource: input.customerSource || null,
          notes: input.notes || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
  },

  async convertLeadToCustomerTransaction(
    leadId: string,
    actorUserId: string,
    options?: Partial<ConvertLeadOptionsInput>,
  ) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [lead] = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.id, leadId), isNull(leads.deletedAt)))
        .limit(1);
      if (!lead) return { status: 'not_found' as const };
      if (lead.convertedCustomerId) return { status: 'already_converted' as const };
      if (lead.stage === 'lost' || lead.stage === 'not_interested') {
        return { status: 'invalid_stage' as const };
      }

      let customer: typeof customers.$inferSelect | undefined;
      if (options?.existingCustomerId) {
        const [existing] = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.id, options.existingCustomerId), isNull(customers.deletedAt)))
          .limit(1);
        if (!existing) return { status: 'customer_not_found' as const };
        customer = existing;
      } else {
        const [dupByPhone] = await tx
          .select({ id: customers.id, customerCode: customers.customerCode, companyName: customers.companyName })
          .from(customers)
          .where(and(eq(customers.primaryPhone, lead.phone), isNull(customers.deletedAt)))
          .limit(1);
        if (dupByPhone) {
          return { status: 'duplicate_customer_phone' as const, existingCustomer: dupByPhone };
        }

        const [custCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(customers);
        const customerCode = `CUST-${String((custCount?.count ?? 0) + 1).padStart(4, '0')}`;

        const mappedType =
          options?.customerType ??
          (lead.customerType === 'residential_society'
            ? 'society'
            : lead.customerType === 'builder_developer'
              ? 'builder'
              : lead.customerType === 'hospital'
                ? 'hospital'
                : lead.customerType === 'industrial_building'
                  ? 'industrial'
                  : lead.customerType === 'individual'
                    ? 'individual'
                    : 'commercial');

        const [inserted] = await tx
          .insert(customers)
          .values({
            customerCode,
            companyName: lead.companyName || lead.contactName,
            customerType: mappedType,
            customerStatus: 'active',
            primaryPhone: lead.phone,
            alternatePhone: lead.alternatePhone || null,
            whatsappNumber: lead.whatsappNumber || null,
            email: lead.email || null,
            billingAddress: lead.address || null,
            communicationAddress: lead.address || null,
            city: lead.city || null,
            state: lead.state || null,
            postalCode: lead.postalCode || null,
            sourceLeadId: lead.id,
            accountManagerEmployeeId: lead.assignedEmployeeId ?? null,
            isActive: true,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .returning();

        if (!inserted) throw new Error('Failed to create customer from lead');
        customer = inserted;

        await tx.insert(customerContacts).values({
          customerId: customer.id,
          fullName: lead.contactName,
          phone: lead.phone,
          alternatePhone: lead.alternatePhone || null,
          whatsappNumber: lead.whatsappNumber || null,
          email: lead.email || null,
          isPrimary: true,
          isActive: true,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      if (options?.createSite ?? Boolean(lead.buildingName || lead.address || lead.city)) {
        const [siteCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(sites);
        const siteCode = `SITE-${String((siteCount?.count ?? 0) + 1).padStart(4, '0')}`;
        await tx.insert(sites).values({
          siteCode,
          customerId: customer.id,
          siteName: lead.buildingName || lead.companyName || `${lead.contactName} Site`,
          buildingName: lead.buildingName || null,
          address: lead.address || lead.city || 'Address pending',
          area: lead.area || null,
          city: lead.city || 'City pending',
          state: lead.state || null,
          postalCode: lead.postalCode || null,
          floorsCount: 5,
          contactPerson: lead.contactName,
          contactPhone: lead.phone,
          isActive: true,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        });
      }

      let convertedOpportunityId: string | null = lead.convertedOpportunityId ?? null;
      if (options?.createOpportunity) {
        const [oppCount] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(crmOpportunities);
        const oppNo = `OPP-${String((oppCount?.count ?? 0) + 1).padStart(4, '0')}`;
        const [opp] = await tx
          .insert(crmOpportunities)
          .values({
            opportunityNumber: oppNo,
            opportunityName:
              options.opportunityName?.trim() || `${lead.companyName || lead.contactName} — Elevator Deal`,
            leadId: lead.id,
            customerId: customer.id,
            estimatedValue: String(lead.estimatedValue ?? '0'),
            expectedClosingDate: lead.expectedClosingDate || null,
            assignedEmployeeId: lead.assignedEmployeeId ?? null,
            probabilityPercent: PIPELINE_STAGE_PROBABILITY.won,
            stage: 'won',
            orderConfirmationRef: options.orderConfirmationRef || null,
            wonAt: new Date(),
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .returning();
        if (opp) {
          convertedOpportunityId = opp.id;
          await tx.insert(crmOpportunityHistory).values({
            opportunityId: opp.id,
            fromStage: null,
            toStage: 'won',
            remarks: `Auto-created during lead conversion (${lead.leadNumber})`,
            changedByUserId: actorUserId,
          });
        }
      }

      await tx
        .update(leads)
        .set({
          stage: 'won',
          convertedCustomerId: customer.id,
          convertedOpportunityId,
          convertedAt: new Date(),
          updatedBy: actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(leads.id, lead.id));

      await tx.insert(crmActivityLogs).values({
        entityType: 'lead',
        entityId: lead.id,
        action: 'lead.converted',
        previousValue: { stage: lead.stage },
        newValue: { stage: 'won', customerId: customer.id, customerCode: customer.customerCode },
        remarks: `Converted lead ${lead.leadNumber} to customer ${customer.customerCode}`,
        actorUserId,
      });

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
        siteId: customerContacts.siteId,
        siteName: sites.siteName,
        fullName: customerContacts.fullName,
        designation: customerContacts.designation,
        department: customerContacts.department,
        phone: customerContacts.phone,
        alternatePhone: customerContacts.alternatePhone,
        whatsappNumber: customerContacts.whatsappNumber,
        email: customerContacts.email,
        preferredMethod: customerContacts.preferredMethod,
        isPrimary: customerContacts.isPrimary,
        isActive: customerContacts.isActive,
        remarks: customerContacts.remarks,
      })
      .from(customerContacts)
      .innerJoin(customers, eq(customerContacts.customerId, customers.id))
      .leftJoin(sites, eq(customerContacts.siteId, sites.id))
      .orderBy(asc(customerContacts.fullName));
    return rows.map((r) => ({ ...r, siteName: r.siteName ?? null }));
  },

  async createContact(input: CreateCustomerContactInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      if (input.isPrimary) {
        await tx
          .update(customerContacts)
          .set({ isPrimary: false, updatedBy: actorUserId, updatedAt: new Date() })
          .where(eq(customerContacts.customerId, input.customerId));
      }
      const [created] = await tx
        .insert(customerContacts)
        .values({
          customerId: input.customerId,
          siteId: input.siteId ?? null,
          fullName: input.fullName,
          designation: input.designation || null,
          department: input.department || null,
          phone: input.phone,
          alternatePhone: input.alternatePhone || null,
          whatsappNumber: input.whatsappNumber || null,
          email: input.email || null,
          preferredMethod: input.preferredMethod ?? 'phone',
          isPrimary: input.isPrimary,
          isActive: input.isActive ?? true,
          remarks: input.remarks || null,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();
      return created;
    });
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
        buildingName: sites.buildingName,
        buildingType: sites.buildingType,
        address: sites.address,
        area: sites.area,
        city: sites.city,
        state: sites.state,
        postalCode: sites.postalCode,
        floorsCount: sites.floorsCount,
        buildingsCount: sites.buildingsCount,
        contactPerson: sites.contactPerson,
        contactPhone: sites.contactPhone,
        remarks: sites.remarks,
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
          buildingName: input.buildingName || null,
          buildingType: input.buildingType || null,
          address: input.address,
          area: input.area || null,
          city: input.city,
          state: input.state || null,
          postalCode: input.postalCode || null,
          floorsCount: input.floorsCount,
          buildingsCount: input.buildingsCount ?? 1,
          contactPerson: input.contactPerson || null,
          contactPhone: input.contactPhone || null,
          remarks: input.remarks || null,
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
        brand: elevators.brand,
        makeModel: elevators.makeModel,
        elevatorType: elevators.elevatorType,
        driveType: elevators.driveType,
        capacityKg: elevators.capacityKg,
        stopsCount: elevators.stopsCount,
        speedMps: elevators.speedMps,
        installationDate: elevators.installationDate,
        warrantyExpiryDate: elevators.warrantyExpiryDate,
        currentCondition: elevators.currentCondition,
        existingMaintenanceProvider: elevators.existingMaintenanceProvider,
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
          brand: input.brand || null,
          makeModel: input.makeModel,
          elevatorType: input.elevatorType,
          driveType: input.driveType,
          capacityKg: input.capacityKg,
          stopsCount: input.stopsCount,
          speedMps: input.speedMps || null,
          installationDate: input.installationDate || null,
          warrantyExpiryDate: input.warrantyExpiryDate || null,
          currentCondition: input.currentCondition || null,
          existingMaintenanceProvider: input.existingMaintenanceProvider || null,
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

  async getCustomer360Profile(customerId: string): Promise<Customer360Profile | null> {
    const db = getDb();
    const [custRow] = await db
      .select({
        customer: customers,
        accountManagerName: employees.fullName,
      })
      .from(customers)
      .leftJoin(employees, eq(customers.accountManagerEmployeeId, employees.id))
      .where(and(eq(customers.id, customerId), isNull(customers.deletedAt)))
      .limit(1);

    if (!custRow) return null;
    const cust = custRow.customer;

    const [
      contactRows,
      siteRows,
      amcRows,
      enquiryRows,
      oppRows,
      docRows,
      complaintRows,
      taskRows,
      paymentRows,
      commRows,
      leadLinkRows,
      auditRows,
      crmLogRows,
    ] = await Promise.all([
      db
        .select({
          contact: customerContacts,
          siteName: sites.siteName,
        })
        .from(customerContacts)
        .leftJoin(sites, eq(customerContacts.siteId, sites.id))
        .where(eq(customerContacts.customerId, customerId))
        .orderBy(desc(customerContacts.isPrimary), asc(customerContacts.fullName)),
      db
        .select()
        .from(sites)
        .where(and(eq(sites.customerId, customerId), isNull(sites.deletedAt)))
        .orderBy(asc(sites.siteName)),
      db
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.customerId, customerId), isNull(amcContracts.deletedAt)))
        .orderBy(desc(amcContracts.endDate)),
      db
        .select()
        .from(crmEnquiries)
        .where(and(eq(crmEnquiries.customerId, customerId), isNull(crmEnquiries.deletedAt)))
        .orderBy(desc(crmEnquiries.enquiryDate)),
      db
        .select()
        .from(crmOpportunities)
        .where(and(eq(crmOpportunities.customerId, customerId), isNull(crmOpportunities.deletedAt)))
        .orderBy(desc(crmOpportunities.createdAt)),
      db
        .select()
        .from(commercialDocuments)
        .where(and(eq(commercialDocuments.customerId, customerId), isNull(commercialDocuments.deletedAt)))
        .orderBy(desc(commercialDocuments.issueDate)),
      db
        .select()
        .from(serviceComplaints)
        .where(eq(serviceComplaints.customerId, customerId))
        .orderBy(desc(serviceComplaints.reportedAt)),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.customerId, customerId), isNull(tasks.deletedAt)))
        .orderBy(desc(tasks.dueDate)),
      db
        .select()
        .from(customerPayments)
        .where(eq(customerPayments.customerId, customerId))
        .orderBy(desc(customerPayments.paymentDate)),
      db
        .select({
          comm: crmCommunications,
          authorName: users.fullName,
        })
        .from(crmCommunications)
        .leftJoin(users, eq(crmCommunications.authorUserId, users.id))
        .where(eq(crmCommunications.customerId, customerId))
        .orderBy(desc(crmCommunications.communicationAt)),
      db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.convertedCustomerId, customerId), isNull(leads.deletedAt))),
      db
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          actorName: users.fullName,
          createdAt: auditLogs.createdAt,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(and(eq(auditLogs.entityType, 'customer'), eq(auditLogs.entityId, customerId)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(40),
      db
        .select({
          id: crmActivityLogs.id,
          action: crmActivityLogs.action,
          remarks: crmActivityLogs.remarks,
          actorName: users.fullName,
          createdAt: crmActivityLogs.createdAt,
        })
        .from(crmActivityLogs)
        .leftJoin(users, eq(crmActivityLogs.actorUserId, users.id))
        .where(eq(crmActivityLogs.entityId, customerId))
        .orderBy(desc(crmActivityLogs.createdAt))
        .limit(40),
    ]);

    const siteIds = siteRows.map((s) => s.id);
    const elevatorRows =
      siteIds.length > 0
        ? await db
            .select({
              elevator: elevators,
              siteName: sites.siteName,
            })
            .from(elevators)
            .innerJoin(sites, eq(elevators.siteId, sites.id))
            .where(and(inArray(elevators.siteId, siteIds), isNull(elevators.deletedAt)))
            .orderBy(asc(elevators.elevatorCode))
        : [];

    const elevatorIds = elevatorRows.map((e) => e.elevator.id);
    const [serviceHistoryRows, amcElevatorLinks, followUpRows] = await Promise.all([
      elevatorIds.length > 0
        ? db
            .select({
              sh: elevatorServiceHistory,
              elevatorCode: elevators.elevatorCode,
              elevatorName: elevators.elevatorName,
              siteName: sites.siteName,
              technicianName: employees.fullName,
            })
            .from(elevatorServiceHistory)
            .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
            .innerJoin(sites, eq(elevators.siteId, sites.id))
            .leftJoin(employees, eq(elevatorServiceHistory.technicianEmployeeId, employees.id))
            .where(inArray(elevatorServiceHistory.elevatorId, elevatorIds))
            .orderBy(desc(elevatorServiceHistory.serviceDate))
        : Promise.resolve([]),
      elevatorIds.length > 0
        ? db
            .select({
              elevatorId: amcContractElevators.elevatorId,
              status: amcContracts.status,
            })
            .from(amcContractElevators)
            .innerJoin(amcContracts, eq(amcContractElevators.amcContractId, amcContracts.id))
            .where(inArray(amcContractElevators.elevatorId, elevatorIds))
        : Promise.resolve([]),
      db
        .select()
        .from(leadFollowUps)
        .where(
          leadLinkRows.length > 0
            ? or(
                eq(leadFollowUps.customerId, customerId),
                inArray(
                  leadFollowUps.leadId,
                  leadLinkRows.map((l) => l.id),
                ),
              )
            : eq(leadFollowUps.customerId, customerId),
        )
        .orderBy(desc(leadFollowUps.scheduledAt)),
    ]);

    const elevBySite = new Map<string, number>();
    for (const e of elevatorRows) {
      elevBySite.set(e.elevator.siteId, (elevBySite.get(e.elevator.siteId) ?? 0) + 1);
    }

    const amcStatusByElevator = new Map<string, string>();
    for (const link of amcElevatorLinks) {
      if (!amcStatusByElevator.has(link.elevatorId) || link.status === 'active') {
        amcStatusByElevator.set(link.elevatorId, link.status);
      }
    }

    const timeline = [
      ...crmLogRows.map((r) => ({
        id: r.id,
        action: r.action,
        actorName: r.actorName ?? null,
        remarks: r.remarks ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      ...auditRows.map((r) => ({
        id: r.id,
        action: r.action,
        actorName: r.actorName ?? null,
        remarks: null,
        createdAt: r.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      customer: {
        id: cust.id,
        customerCode: cust.customerCode,
        companyName: cust.companyName,
        customerType: cust.customerType,
        customerStatus: cust.customerStatus,
        gstin: cust.gstin,
        pan: cust.pan,
        primaryPhone: cust.primaryPhone,
        alternatePhone: cust.alternatePhone,
        whatsappNumber: cust.whatsappNumber,
        email: cust.email,
        billingAddress: cust.billingAddress,
        communicationAddress: cust.communicationAddress,
        city: cust.city,
        state: cust.state,
        postalCode: cust.postalCode,
        accountManagerEmployeeId: cust.accountManagerEmployeeId,
        accountManagerName: custRow.accountManagerName ?? null,
        customerSource: cust.customerSource,
        notes: cust.notes,
        isActive: cust.isActive,
        sitesCount: siteRows.length,
        elevatorsCount: elevatorRows.length,
        createdAt: cust.createdAt.toISOString(),
      },
      contacts: contactRows.map(({ contact: c, siteName }) => ({
        id: c.id,
        customerId: c.customerId,
        customerName: cust.companyName,
        siteId: c.siteId,
        siteName: siteName ?? null,
        fullName: c.fullName,
        designation: c.designation,
        department: c.department,
        phone: c.phone,
        alternatePhone: c.alternatePhone,
        whatsappNumber: c.whatsappNumber,
        email: c.email,
        preferredMethod: c.preferredMethod,
        isPrimary: c.isPrimary,
        isActive: c.isActive,
        remarks: c.remarks,
      })),
      sites: siteRows.map((s) => ({
        id: s.id,
        siteCode: s.siteCode,
        customerId: s.customerId,
        customerName: cust.companyName,
        siteName: s.siteName,
        buildingName: s.buildingName,
        buildingType: s.buildingType,
        address: s.address,
        area: s.area,
        city: s.city,
        state: s.state,
        postalCode: s.postalCode,
        floorsCount: s.floorsCount,
        buildingsCount: s.buildingsCount,
        contactPerson: s.contactPerson,
        contactPhone: s.contactPhone,
        remarks: s.remarks,
        isActive: s.isActive,
        elevatorsCount: elevBySite.get(s.id) ?? 0,
      })),
      elevators: elevatorRows.map(({ elevator: e, siteName }) => ({
        id: e.id,
        elevatorCode: e.elevatorCode,
        siteId: e.siteId,
        siteName,
        customerName: cust.companyName,
        elevatorName: e.elevatorName,
        serialNumber: e.serialNumber,
        brand: e.brand,
        makeModel: e.makeModel,
        elevatorType: e.elevatorType,
        driveType: e.driveType,
        capacityKg: e.capacityKg,
        stopsCount: e.stopsCount,
        speedMps: e.speedMps,
        installationDate: e.installationDate,
        warrantyExpiryDate: e.warrantyExpiryDate,
        currentCondition: e.currentCondition,
        existingMaintenanceProvider: e.existingMaintenanceProvider,
        amcStatus: amcStatusByElevator.get(e.id) ?? null,
        status: e.status,
      })),
      enquiries: enquiryRows.map((e) => ({
        id: e.id,
        enquiryNumber: e.enquiryNumber,
        enquiryType: e.enquiryType,
        stage: e.stage,
        budget: e.budget,
        enquiryDate: e.enquiryDate,
      })),
      opportunities: oppRows.map((o) => ({
        id: o.id,
        opportunityNumber: o.opportunityNumber,
        opportunityName: o.opportunityName,
        stage: o.stage,
        estimatedValue: o.estimatedValue,
        expectedClosingDate: o.expectedClosingDate,
      })),
      quotations: docRows
        .filter((d) => d.documentType === 'estimate')
        .map((d) => ({
          id: d.id,
          documentNumber: d.documentNumber,
          subject: d.subject,
          issueDate: d.issueDate,
          totalAmount: d.totalAmount,
          status: d.status,
        })),
      orders: docRows
        .filter((d) => d.documentType === 'contract' || d.documentType === 'work_order' || d.documentType === 'invoice')
        .map((d) => ({
          id: d.id,
          documentNumber: d.documentNumber,
          documentType: d.documentType,
          subject: d.subject,
          issueDate: d.issueDate,
          totalAmount: d.totalAmount,
          status: d.status,
        })),
      amcContracts: amcRows.map((a) => ({
        id: a.id,
        contractNumber: a.contractNumber,
        planType: a.planType,
        startDate: a.startDate,
        endDate: a.endDate,
        contractValue: a.contractValue,
        status: a.status,
      })),
      serviceHistory: serviceHistoryRows.map((r) => ({
        id: r.sh.id,
        elevatorId: r.sh.elevatorId,
        elevatorCode: r.elevatorCode,
        elevatorName: r.elevatorName,
        siteName: r.siteName,
        serviceDate: r.sh.serviceDate,
        serviceType: r.sh.serviceType,
        technicianName: r.technicianName ?? null,
        summary: r.sh.summary,
        partsReplaced: r.sh.partsReplaced,
      })),
      complaints: complaintRows.map((c) => ({
        id: c.id,
        complaintNumber: c.complaintNumber,
        complaintTitle: c.complaintTitle,
        severity: c.severity,
        status: c.status,
        reportedAt: c.reportedAt.toISOString(),
      })),
      tasks: taskRows.map((t) => ({
        id: t.id,
        taskNumber: t.taskNumber,
        title: t.title,
        status: t.status,
        dueDate: t.dueDate,
      })),
      payments: paymentRows.map((p) => ({
        id: p.id,
        receiptNumber: p.receiptNumber,
        amount: p.amount,
        paymentDate: p.paymentDate,
        paymentMethod: p.paymentMode,
      })),
      followUps: followUpRows.map((f) => ({
        id: f.id,
        followUpType: f.followUpType,
        scheduledAt: f.scheduledAt.toISOString(),
        status: f.status,
        outcome: f.outcome ?? null,
      })),
      communications: commRows.map(({ comm, authorName }) => ({
        id: comm.id,
        communicationType: comm.communicationType,
        communicationAt: comm.communicationAt.toISOString(),
        summary: comm.summary,
        authorName: authorName ?? null,
      })),
      activityTimeline: timeline,
    };
  },
};
