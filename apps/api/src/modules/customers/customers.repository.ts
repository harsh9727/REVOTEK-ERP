import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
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
  type ListCustomerSubResourceQuery,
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
  customerActivityLogs,
  customerAddresses,
  customerContacts,
  customerDocuments,
  customerPayments,
  customers,
  customerStatusHistory,
  elevatorServiceHistory,
  elevators,
  employees,
  leadFollowUps,
  leads,
  mediaAssets,
  serviceComplaints,
  sites,
  tasks,
  users,
} from '../../db/schema/index.js';
import {
  assertCanAccessCustomerRecord,
  maskCustomerItem,
  recordCustomerActivity,
  type CustomerAccessScope,
} from './customers.scope.js';

export const customersRepository = {
  async listCustomers(
    query: ListCustomersQuery,
    scope?: CustomerAccessScope,
  ): Promise<{ items: CustomerItem[]; totalItems: number }> {
    const db = getDb();
    const conditions: SQL[] = [isNull(customers.deletedAt)];

    if (query.isArchived === 'true') conditions.push(eq(customers.isArchived, true));
    else if (query.isArchived === 'false') conditions.push(eq(customers.isArchived, false));

    if (query.customerType !== 'all') {
      conditions.push(eq(customers.customerType, query.customerType));
    }
    if (query.customerStatus !== 'all') {
      conditions.push(eq(customers.customerStatus, query.customerStatus));
    }
    if (query.isActive === 'true') conditions.push(eq(customers.isActive, true));
    if (query.isActive === 'false') conditions.push(eq(customers.isActive, false));
    if (query.city?.trim()) conditions.push(ilike(customers.city, `%${query.city.trim()}%`));
    if (query.state?.trim()) conditions.push(ilike(customers.state, `%${query.state.trim()}%`));
    if (query.postalCode?.trim()) {
      conditions.push(ilike(customers.postalCode, `%${query.postalCode.trim()}%`));
    }
    if (query.accountManagerEmployeeId) {
      conditions.push(eq(customers.accountManagerEmployeeId, query.accountManagerEmployeeId));
    }
    if (query.customerSource?.trim()) {
      conditions.push(ilike(customers.customerSource, `%${query.customerSource.trim()}%`));
    }
    if (query.fromDate) {
      conditions.push(gte(customers.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`)));
    }
    if (query.toDate) {
      conditions.push(lte(customers.createdAt, new Date(`${query.toDate}T23:59:59.999Z`)));
    }

    if (scope?.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conditions.push(inArray(customers.id, ids));
    } else if (scope?.isSalesExecutive && scope.ownEmployeeId) {
      const leadIds = scope.salesAllowedLeadCustomerIds ?? [];
      if (leadIds.length > 0) {
        conditions.push(
          sql`(${customers.accountManagerEmployeeId} = ${scope.ownEmployeeId} OR ${customers.createdBy} = ${scope.userId} OR ${inArray(customers.id, leadIds)})`,
        );
      } else {
        conditions.push(
          sql`(${customers.accountManagerEmployeeId} = ${scope.ownEmployeeId} OR ${customers.createdBy} = ${scope.userId})`,
        );
      }
    }

    if (query.search?.trim()) {
      const pattern = `%${query.search.trim()}%`;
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

    if (query.amcStatus && query.amcStatus !== 'all') {
      const todayStr = new Date().toISOString().slice(0, 10);
      const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
      const amcActiveRows = await db
        .select({
          customerId: amcContracts.customerId,
          endDate: amcContracts.endDate,
        })
        .from(amcContracts)
        .where(and(eq(amcContracts.status, 'active'), isNull(amcContracts.deletedAt)));

      const activeIds = Array.from(new Set(amcActiveRows.map((a) => a.customerId)));
      const expiringIds = Array.from(
        new Set(
          amcActiveRows
            .filter((a) => a.endDate >= todayStr && a.endDate <= in30Days)
            .map((a) => a.customerId),
        ),
      );

      if (query.amcStatus === 'with_amc') {
        if (activeIds.length === 0) return { items: [], totalItems: 0 };
        conditions.push(inArray(customers.id, activeIds));
      } else if (query.amcStatus === 'expiring') {
        if (expiringIds.length === 0) return { items: [], totalItems: 0 };
        conditions.push(inArray(customers.id, expiringIds));
      } else if (query.amcStatus === 'without_amc' && activeIds.length > 0) {
        conditions.push(sql`${customers.id} NOT IN (${sql.join(activeIds.map((id) => sql`${id}`), sql`, `)})`);
      }
    }

    const whereClause = and(...conditions);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customers)
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const orderExpr =
      query.sortBy === 'companyName'
        ? query.sortOrder === 'asc'
          ? asc(customers.companyName)
          : desc(customers.companyName)
        : query.sortBy === 'customerCode'
          ? query.sortOrder === 'asc'
            ? asc(customers.customerCode)
            : desc(customers.customerCode)
          : query.sortOrder === 'asc'
            ? asc(customers.createdAt)
            : desc(customers.createdAt);

    const rows = await db
      .select({
        customer: customers,
        accountManagerName: employees.fullName,
      })
      .from(customers)
      .leftJoin(employees, eq(customers.accountManagerEmployeeId, employees.id))
      .where(whereClause)
      .orderBy(orderExpr)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    const custIds = rows.map((r) => r.customer.id);
    const [siteCounts, elevatorCounts, amcSummaryRows] = await Promise.all([
      db
        .select({ customerId: sites.customerId, count: sql<number>`count(*)::int` })
        .from(sites)
        .where(and(inArray(sites.customerId, custIds), isNull(sites.deletedAt)))
        .groupBy(sites.customerId),
      db
        .select({ customerId: sites.customerId, count: sql<number>`count(${elevators.id})::int` })
        .from(sites)
        .innerJoin(elevators, and(eq(elevators.siteId, sites.id), isNull(elevators.deletedAt)))
        .where(and(inArray(sites.customerId, custIds), isNull(sites.deletedAt)))
        .groupBy(sites.customerId),
      db
        .select({
          customerId: amcContracts.customerId,
          status: amcContracts.status,
          endDate: amcContracts.endDate,
        })
        .from(amcContracts)
        .where(and(inArray(amcContracts.customerId, custIds), isNull(amcContracts.deletedAt))),
    ]);

    const siteMap = new Map(siteCounts.map((s) => [s.customerId, s.count]));
    const elevMap = new Map(elevatorCounts.map((e) => [e.customerId, e.count]));
    const todayStr = new Date().toISOString().slice(0, 10);
    const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const amcMap = new Map<string, string>();
    for (const a of amcSummaryRows) {
      if (a.status === 'active') {
        if (a.endDate >= todayStr && a.endDate <= in30Days && amcMap.get(a.customerId) !== 'Active') {
          amcMap.set(a.customerId, 'Expiring Soon');
        } else {
          amcMap.set(a.customerId, 'Active');
        }
      } else if (!amcMap.has(a.customerId)) {
        amcMap.set(a.customerId, a.status === 'expired' ? 'Expired' : 'None');
      }
    }

    return {
      totalItems,
      items: rows.map(({ customer: r, accountManagerName }) => {
        const mapped: CustomerItem = {
          id: r.id,
          customerCode: r.customerCode,
          companyName: r.companyName,
          customerType: r.customerType,
          customerCategory: r.customerCategory,
          customerStatus: r.customerStatus,
          registrationDate: r.registrationDate,
          contactPersonName: r.contactPersonName,
          contactDesignation: r.contactDesignation,
          gstin: r.gstin,
          pan: r.pan,
          businessRegDetails: r.businessRegDetails,
          taxCategory: r.taxCategory,
          primaryPhone: r.primaryPhone,
          alternatePhone: r.alternatePhone,
          whatsappNumber: r.whatsappNumber,
          email: r.email,
          alternateEmail: r.alternateEmail,
          preferredMethod: r.preferredMethod,
          billingAddress: r.billingAddress,
          communicationAddress: r.communicationAddress,
          sameAsBillingAddress: r.sameAsBillingAddress,
          city: r.city,
          state: r.state,
          postalCode: r.postalCode,
          country: r.country,
          accountManagerEmployeeId: r.accountManagerEmployeeId,
          accountManagerName: accountManagerName ?? null,
          customerSource: r.customerSource,
          profilePhotoMediaId: r.profilePhotoMediaId,
          companyLogoMediaId: r.companyLogoMediaId,
          notes: r.notes,
          isActive: r.isActive,
          isArchived: r.isArchived,
          archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
          archiveReason: r.archiveReason,
          amcSummary: amcMap.get(r.id) ?? 'None',
          sitesCount: siteMap.get(r.id) ?? 0,
          elevatorsCount: elevMap.get(r.id) ?? 0,
          createdAt: r.createdAt.toISOString(),
        };
        return scope ? maskCustomerItem(scope, mapped) : mapped;
      }),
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

  async findDuplicateCustomer(params: {
    phone?: string;
    gstin?: string;
    companyName?: string;
    excludeId?: string;
  }) {
    const db = getDb();
    const conds: SQL[] = [isNull(customers.deletedAt)];
    if (params.excludeId) conds.push(sql`${customers.id} != ${params.excludeId}`);

    const orParts: SQL[] = [];
    if (params.phone?.trim()) orParts.push(eq(customers.primaryPhone, params.phone.trim()));
    if (params.gstin?.trim()) orParts.push(ilike(customers.gstin, params.gstin.trim()));
    if (params.companyName?.trim()) orParts.push(ilike(customers.companyName, params.companyName.trim()));
    if (orParts.length === 0) return null;

    const match = await db
      .select({
        id: customers.id,
        customerCode: customers.customerCode,
        companyName: customers.companyName,
        primaryPhone: customers.primaryPhone,
        gstin: customers.gstin,
      })
      .from(customers)
      .where(and(...conds, or(...orParts)))
      .limit(1);

    return match[0] ?? null;
  },

  async createCustomer(input: CreateCustomerInput, actorUserId: string) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [countRow] = await tx.select({ count: sql<number>`count(*)::int` }).from(customers);
      const customerCode = `CUST-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;
      const effectiveCommAddr = input.sameAsBillingAddress
        ? input.billingAddress || null
        : input.communicationAddress || null;
      const status = input.customerStatus ?? (input.isActive ? 'active' : 'inactive');

      const [created] = await tx
        .insert(customers)
        .values({
          customerCode,
          companyName: input.companyName,
          customerType: input.customerType,
          customerCategory: input.customerCategory || null,
          customerStatus: status,
          registrationDate: input.registrationDate || new Date().toISOString().slice(0, 10),
          contactPersonName: input.contactPersonName || null,
          contactDesignation: input.contactDesignation || null,
          gstin: input.gstin || null,
          pan: input.pan || null,
          businessRegDetails: input.businessRegDetails || null,
          taxCategory: input.taxCategory || null,
          primaryPhone: input.primaryPhone,
          alternatePhone: input.alternatePhone || null,
          whatsappNumber: input.whatsappNumber || null,
          email: input.email || null,
          alternateEmail: input.alternateEmail || null,
          preferredMethod: input.preferredMethod ?? 'phone',
          billingAddress: input.billingAddress || null,
          communicationAddress: effectiveCommAddr,
          sameAsBillingAddress: input.sameAsBillingAddress ?? true,
          city: input.city || null,
          state: input.state || null,
          postalCode: input.postalCode || null,
          country: input.country || 'India',
          accountManagerEmployeeId: input.accountManagerEmployeeId || null,
          customerSource: input.customerSource || null,
          profilePhotoMediaId: input.profilePhotoMediaId || null,
          companyLogoMediaId: input.companyLogoMediaId || null,
          notes: input.notes || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (created) {
        if (input.billingAddress && input.city) {
          await tx.insert(customerAddresses).values({
            customerId: created.id,
            addressType: 'billing',
            addressLine1: input.billingAddress.slice(0, 250),
            city: input.city,
            state: input.state || null,
            postalCode: input.postalCode || null,
            country: input.country || 'India',
            isPrimary: true,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          });
        }
        if (input.contactPersonName?.trim()) {
          await tx.insert(customerContacts).values({
            customerId: created.id,
            contactCode: 'CON-0001',
            fullName: input.contactPersonName.trim(),
            designation: input.contactDesignation || null,
            phone: input.primaryPhone,
            alternatePhone: input.alternatePhone || null,
            whatsappNumber: input.whatsappNumber || null,
            email: input.email || null,
            preferredMethod: input.preferredMethod ?? 'phone',
            isPrimary: true,
            isActive: true,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          });
        }
        await tx.insert(customerStatusHistory).values({
          customerId: created.id,
          previousStatus: null,
          newStatus: status,
          reason: 'Initial customer registration',
          changedByUserId: actorUserId,
        });
        await tx.insert(customerActivityLogs).values({
          customerId: created.id,
          entityType: 'customer',
          entityId: created.id,
          action: 'customer.created',
          newValue: { customerCode: created.customerCode, companyName: created.companyName },
          remarks: `Registered customer ${created.customerCode}`,
          actorUserId,
        });
      }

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
            registrationDate: new Date().toISOString().slice(0, 10),
            contactPersonName: lead.contactName,
            primaryPhone: lead.phone,
            alternatePhone: lead.alternatePhone || null,
            whatsappNumber: lead.whatsappNumber || null,
            email: lead.email || null,
            billingAddress: lead.address || null,
            communicationAddress: lead.address || null,
            sameAsBillingAddress: true,
            city: lead.city || null,
            state: lead.state || null,
            postalCode: lead.postalCode || null,
            sourceLeadId: lead.id,
            accountManagerEmployeeId: lead.assignedEmployeeId ?? null,
            customerSource: 'CRM Lead Conversion',
            isActive: true,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          })
          .returning();

        if (!inserted) throw new Error('Failed to create customer from lead');
        customer = inserted;

        await tx.insert(customerContacts).values({
          customerId: customer.id,
          contactCode: 'CON-0001',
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

        await tx.insert(customerStatusHistory).values({
          customerId: customer.id,
          previousStatus: null,
          newStatus: 'active',
          reason: `Converted from Lead ${lead.leadNumber}`,
          changedByUserId: actorUserId,
        });
      }

      if (options?.createSite ?? Boolean(lead.buildingName || lead.address || lead.city)) {
        const targetSiteName = lead.buildingName || lead.companyName || `${lead.contactName} Site`;
        const [dupSite] = await tx
          .select({ id: sites.id })
          .from(sites)
          .where(
            and(
              eq(sites.customerId, customer.id),
              ilike(sites.siteName, targetSiteName),
              isNull(sites.deletedAt),
            ),
          )
          .limit(1);

        if (!dupSite) {
          const [siteCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(sites);
          const siteCode = `SITE-${String((siteCount?.count ?? 0) + 1).padStart(4, '0')}`;
          await tx.insert(sites).values({
            siteCode,
            customerId: customer.id,
            siteName: targetSiteName,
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
      }

      let convertedOpportunityId: string | null = lead.convertedOpportunityId ?? null;
      if (options?.createOpportunity) {
        const [oppCount] = await tx.select({ count: sql<number>`count(*)::int` }).from(crmOpportunities);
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

      await tx.insert(customerActivityLogs).values({
        customerId: customer.id,
        entityType: 'customer',
        entityId: customer.id,
        action: 'customer.converted_from_lead',
        newValue: { leadId: lead.id, leadNumber: lead.leadNumber },
        remarks: `Converted from Lead ${lead.leadNumber}`,
        actorUserId,
      });

      return { status: 'converted' as const, customer };
    });
  },

  async listContacts(
    query?: Partial<ListCustomerSubResourceQuery>,
    scope?: CustomerAccessScope,
  ): Promise<{ items: CustomerContactItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(customers.deletedAt)];
    if (query?.customerId) conds.push(eq(customerContacts.customerId, query.customerId));
    if (query?.siteId) conds.push(eq(customerContacts.siteId, query.siteId));
    if (query?.isActive === 'true') conds.push(eq(customerContacts.isActive, true));
    if (query?.isActive === 'false') conds.push(eq(customerContacts.isActive, false));
    if (query?.isArchived === 'true') conds.push(eq(customerContacts.isArchived, true));
    else if (query?.isArchived === 'false') conds.push(eq(customerContacts.isArchived, false));

    if (scope?.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(customerContacts.customerId, ids));
    }
    if (query?.search?.trim()) {
      const p = `%${query.search.trim()}%`;
      const c = or(
        ilike(customerContacts.fullName, p),
        ilike(customerContacts.phone, p),
        ilike(customerContacts.email, p),
        ilike(customers.companyName, p),
      );
      if (c) conds.push(c);
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(customerContacts)
      .innerJoin(customers, eq(customerContacts.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 200;

    const rows = await db
      .select({
        id: customerContacts.id,
        contactCode: customerContacts.contactCode,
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
        isArchived: customerContacts.isArchived,
        remarks: customerContacts.remarks,
      })
      .from(customerContacts)
      .innerJoin(customers, eq(customerContacts.customerId, customers.id))
      .leftJoin(sites, eq(customerContacts.siteId, sites.id))
      .where(whereClause)
      .orderBy(desc(customerContacts.isPrimary), asc(customerContacts.fullName))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({ ...r, siteName: r.siteName ?? null })),
    };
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
      const [countRow] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(customerContacts)
        .where(eq(customerContacts.customerId, input.customerId));
      const contactCode = `CON-${String((countRow?.count ?? 0) + 1).padStart(4, '0')}`;

      const [created] = await tx
        .insert(customerContacts)
        .values({
          contactCode,
          customerId: input.customerId,
          siteId: input.siteId || null,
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

      await tx.insert(customerActivityLogs).values({
        customerId: input.customerId,
        entityType: 'customer_contact',
        entityId: created?.id ?? null,
        action: 'contact.created',
        newValue: { fullName: input.fullName, isPrimary: input.isPrimary },
        remarks: `Added contact ${input.fullName}`,
        actorUserId,
      });

      return created;
    });
  },

  async listSites(
    query?: Partial<ListCustomerSubResourceQuery>,
    scope?: CustomerAccessScope,
  ): Promise<{ items: SiteItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(sites.deletedAt)];
    if (query?.customerId) conds.push(eq(sites.customerId, query.customerId));
    if (query?.city?.trim()) conds.push(ilike(sites.city, `%${query.city.trim()}%`));
    if (query?.isActive === 'true') conds.push(eq(sites.isActive, true));
    if (query?.isActive === 'false') conds.push(eq(sites.isActive, false));
    if (query?.isArchived === 'true') conds.push(eq(sites.isArchived, true));
    else if (query?.isArchived === 'false') conds.push(eq(sites.isArchived, false));

    if (scope?.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(sites.customerId, ids));
    }
    if (query?.search?.trim()) {
      const p = `%${query.search.trim()}%`;
      const c = or(
        ilike(sites.siteCode, p),
        ilike(sites.siteName, p),
        ilike(sites.buildingName, p),
        ilike(sites.city, p),
        ilike(customers.companyName, p),
      );
      if (c) conds.push(c);
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sites)
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 200;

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
        siteManagerEmployeeId: sites.siteManagerEmployeeId,
        siteManagerName: employees.fullName,
        remarks: sites.remarks,
        isActive: sites.isActive,
        isArchived: sites.isArchived,
      })
      .from(sites)
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .leftJoin(employees, eq(sites.siteManagerEmployeeId, employees.id))
      .where(whereClause)
      .orderBy(asc(sites.siteName))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const siteIds = rows.map((r) => r.id);
    const elevCounts =
      siteIds.length > 0
        ? await db
            .select({ siteId: elevators.siteId, count: sql<number>`count(*)::int` })
            .from(elevators)
            .where(and(inArray(elevators.siteId, siteIds), isNull(elevators.deletedAt)))
            .groupBy(elevators.siteId)
        : [];
    const map = new Map(elevCounts.map((e) => [e.siteId, e.count]));

    return {
      totalItems,
      items: rows.map((r) => ({
        ...r,
        siteManagerName: r.siteManagerName ?? null,
        elevatorsCount: map.get(r.id) ?? 0,
      })),
    };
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

  async findDuplicateSite(customerId: string, siteName: string, city: string) {
    const db = getDb();
    const [row] = await db
      .select({ id: sites.id, siteCode: sites.siteCode })
      .from(sites)
      .where(
        and(
          eq(sites.customerId, customerId),
          ilike(sites.siteName, siteName.trim()),
          ilike(sites.city, city.trim()),
          isNull(sites.deletedAt),
        ),
      )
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
          siteManagerEmployeeId: input.siteManagerEmployeeId || null,
          photoMediaIds: input.photoMediaIds ?? [],
          documentMediaIds: input.documentMediaIds ?? [],
          remarks: input.remarks || null,
          isActive: input.isActive,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      await tx.insert(customerActivityLogs).values({
        customerId: input.customerId,
        entityType: 'site',
        entityId: created?.id ?? null,
        action: 'site.created',
        newValue: { siteCode, siteName: input.siteName, city: input.city },
        remarks: `Created site ${siteCode} — ${input.siteName}`,
        actorUserId,
      });

      return created;
    });
  },

  async listElevators(
    query?: Partial<ListCustomerSubResourceQuery>,
    scope?: CustomerAccessScope,
  ): Promise<{ items: ElevatorItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [isNull(elevators.deletedAt)];
    if (query?.siteId) conds.push(eq(elevators.siteId, query.siteId));
    if (query?.customerId) conds.push(eq(sites.customerId, query.customerId));
    if (query?.status && query.status !== 'all') {
      conds.push(sql`${elevators.status} = ${query.status}`);
    }
    if (scope?.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(sites.customerId, ids));
    }
    if (query?.search?.trim()) {
      const p = `%${query.search.trim()}%`;
      const c = or(
        ilike(elevators.elevatorCode, p),
        ilike(elevators.elevatorName, p),
        ilike(elevators.makeModel, p),
        ilike(sites.siteName, p),
        ilike(customers.companyName, p),
      );
      if (c) conds.push(c);
    }

    const whereClause = and(...conds);
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(elevators)
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 200;

    const rows = await db
      .select({
        id: elevators.id,
        elevatorCode: elevators.elevatorCode,
        siteId: elevators.siteId,
        siteName: sites.siteName,
        customerId: customers.id,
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
        controllerDetails: elevators.controllerDetails,
        installationDate: elevators.installationDate,
        warrantyStartDate: elevators.warrantyStartDate,
        warrantyExpiryDate: elevators.warrantyExpiryDate,
        currentCondition: elevators.currentCondition,
        existingMaintenanceProvider: elevators.existingMaintenanceProvider,
        technicalRemarks: elevators.technicalRemarks,
        status: elevators.status,
      })
      .from(elevators)
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .where(whereClause)
      .orderBy(asc(elevators.elevatorCode))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return { totalItems, items: rows };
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
      const [siteRow] = await tx
        .select({ customerId: sites.customerId })
        .from(sites)
        .where(eq(sites.id, input.siteId))
        .limit(1);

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
          controllerDetails: input.controllerDetails || null,
          installationDate: input.installationDate || null,
          warrantyStartDate: input.warrantyStartDate || null,
          warrantyExpiryDate: input.warrantyExpiryDate || null,
          currentCondition: input.currentCondition || null,
          existingMaintenanceProvider: input.existingMaintenanceProvider || null,
          technicalRemarks: input.technicalRemarks || null,
          status: input.status,
          createdBy: actorUserId,
          updatedBy: actorUserId,
        })
        .returning();

      if (siteRow) {
        await tx.insert(customerActivityLogs).values({
          customerId: siteRow.customerId,
          entityType: 'elevator',
          entityId: created?.id ?? null,
          action: 'elevator.added',
          newValue: { elevatorCode, elevatorName: input.elevatorName },
          remarks: `Registered elevator ${elevatorCode} (${input.elevatorName})`,
          actorUserId,
        });
      }

      return created;
    });
  },

  async listServiceHistory(
    query?: Partial<ListCustomerSubResourceQuery>,
    scope?: CustomerAccessScope,
  ): Promise<{ items: ElevatorServiceHistoryItem[]; totalItems: number }> {
    const db = getDb();
    const conds: SQL[] = [];
    if (query?.elevatorId) conds.push(eq(elevatorServiceHistory.elevatorId, query.elevatorId));
    if (query?.siteId) conds.push(eq(elevators.siteId, query.siteId));
    if (query?.customerId) conds.push(eq(sites.customerId, query.customerId));
    if (scope?.isTechnician) {
      const ids = scope.technicianCustomerIds ?? [];
      if (ids.length === 0) return { items: [], totalItems: 0 };
      conds.push(inArray(sites.customerId, ids));
    }
    if (query?.search?.trim()) {
      const p = `%${query.search.trim()}%`;
      const c = or(
        ilike(elevators.elevatorCode, p),
        ilike(elevators.elevatorName, p),
        ilike(elevatorServiceHistory.serviceType, p),
        ilike(elevatorServiceHistory.summary, p),
      );
      if (c) conds.push(c);
    }

    const whereClause = conds.length > 0 ? and(...conds) : undefined;
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(elevatorServiceHistory)
      .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .where(whereClause);

    const totalItems = countRow?.count ?? 0;
    if (totalItems === 0) return { items: [], totalItems: 0 };

    const page = query?.page ?? 1;
    const pageSize = query?.pageSize ?? 200;

    const rows = await db
      .select({
        id: elevatorServiceHistory.id,
        elevatorId: elevatorServiceHistory.elevatorId,
        elevatorCode: elevators.elevatorCode,
        elevatorName: elevators.elevatorName,
        siteName: sites.siteName,
        customerName: customers.companyName,
        serviceDate: elevatorServiceHistory.serviceDate,
        serviceType: elevatorServiceHistory.serviceType,
        technicianEmployeeId: elevatorServiceHistory.technicianEmployeeId,
        technicianName: employees.fullName,
        summary: elevatorServiceHistory.summary,
        partsReplaced: elevatorServiceHistory.partsReplaced,
      })
      .from(elevatorServiceHistory)
      .innerJoin(elevators, eq(elevatorServiceHistory.elevatorId, elevators.id))
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .innerJoin(customers, eq(sites.customerId, customers.id))
      .leftJoin(employees, eq(elevatorServiceHistory.technicianEmployeeId, employees.id))
      .where(whereClause)
      .orderBy(desc(elevatorServiceHistory.serviceDate))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return {
      totalItems,
      items: rows.map((r) => ({ ...r, technicianName: r.technicianName ?? null })),
    };
  },

  async createServiceHistory(input: CreateServiceHistoryInput, actorUserId: string) {
    const db = getDb();
    const [created] = await db
      .insert(elevatorServiceHistory)
      .values({
        elevatorId: input.elevatorId,
        serviceDate: input.serviceDate,
        serviceType: input.serviceType,
        technicianEmployeeId: input.technicianEmployeeId || null,
        summary: input.summary,
        partsReplaced: input.partsReplaced || null,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .returning();

    const [siteCust] = await db
      .select({ customerId: sites.customerId, elevatorCode: elevators.elevatorCode })
      .from(elevators)
      .innerJoin(sites, eq(elevators.siteId, sites.id))
      .where(eq(elevators.id, input.elevatorId))
      .limit(1);
    if (siteCust) {
      await recordCustomerActivity({
        customerId: siteCust.customerId,
        entityType: 'elevator_service_history',
        entityId: created?.id ?? null,
        action: 'service.logged',
        remarks: `${siteCust.elevatorCode} — ${input.serviceType}: ${input.summary.slice(0, 100)}`,
        actorUserId,
      });
    }
    return created;
  },

  async getCustomer360Profile(
    customerId: string,
    scope?: CustomerAccessScope,
  ): Promise<Customer360Profile | null> {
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
    if (scope) {
      assertCanAccessCustomerRecord(scope, cust);
    }

    const canViewFinance = scope ? scope.canViewFinance : true;
    const canViewTaxIdentity = scope ? scope.canViewTaxIdentity : true;
    const canViewConfidentialDocs = scope ? scope.canViewConfidentialDocs : true;

    const [
      contactRows,
      siteRows,
      addressRows,
      statusHistRows,
      amcRows,
      enquiryRows,
      oppRows,
      docRows,
      custDocRows,
      complaintRows,
      taskRows,
      paymentRows,
      commRows,
      leadLinkRows,
      custActRows,
      auditRows,
      crmLogRows,
    ] = await Promise.all([
      db
        .select({ contact: customerContacts, siteName: sites.siteName })
        .from(customerContacts)
        .leftJoin(sites, eq(customerContacts.siteId, sites.id))
        .where(and(eq(customerContacts.customerId, customerId), eq(customerContacts.isArchived, false)))
        .orderBy(desc(customerContacts.isPrimary), asc(customerContacts.fullName)),
      db
        .select({ site: sites, siteManagerName: employees.fullName })
        .from(sites)
        .leftJoin(employees, eq(sites.siteManagerEmployeeId, employees.id))
        .where(and(eq(sites.customerId, customerId), isNull(sites.deletedAt)))
        .orderBy(asc(sites.siteName)),
      db
        .select()
        .from(customerAddresses)
        .where(eq(customerAddresses.customerId, customerId))
        .orderBy(desc(customerAddresses.isPrimary)),
      db
        .select({ hist: customerStatusHistory, changedByName: users.fullName })
        .from(customerStatusHistory)
        .leftJoin(users, eq(customerStatusHistory.changedByUserId, users.id))
        .where(eq(customerStatusHistory.customerId, customerId))
        .orderBy(desc(customerStatusHistory.changedAt))
        .limit(40),
      db
        .select()
        .from(amcContracts)
        .where(and(eq(amcContracts.customerId, customerId), isNull(amcContracts.deletedAt)))
        .orderBy(desc(amcContracts.endDate)),
      db
        .select()
        .from(crmEnquiries)
        .where(and(eq(crmEnquiries.customerId, customerId), isNull(crmEnquiries.deletedAt)))
        .orderBy(desc(crmEnquiries.enquiryDate))
        .limit(100),
      db
        .select()
        .from(crmOpportunities)
        .where(and(eq(crmOpportunities.customerId, customerId), isNull(crmOpportunities.deletedAt)))
        .orderBy(desc(crmOpportunities.createdAt))
        .limit(100),
      db
        .select()
        .from(commercialDocuments)
        .where(and(eq(commercialDocuments.customerId, customerId), isNull(commercialDocuments.deletedAt)))
        .orderBy(desc(commercialDocuments.issueDate))
        .limit(150),
      db
        .select({
          doc: customerDocuments,
          siteName: sites.siteName,
          originalFilename: mediaAssets.originalFilename,
          mimeType: mediaAssets.mimeType,
          bytes: mediaAssets.bytes,
          uploadedByName: users.fullName,
        })
        .from(customerDocuments)
        .leftJoin(sites, eq(customerDocuments.siteId, sites.id))
        .innerJoin(mediaAssets, eq(customerDocuments.mediaAssetId, mediaAssets.id))
        .leftJoin(users, eq(customerDocuments.createdBy, users.id))
        .where(
          canViewConfidentialDocs
            ? eq(customerDocuments.customerId, customerId)
            : and(
                eq(customerDocuments.customerId, customerId),
                eq(customerDocuments.isConfidential, false),
              ),
        )
        .orderBy(desc(customerDocuments.createdAt))
        .limit(100),
      db
        .select()
        .from(serviceComplaints)
        .where(eq(serviceComplaints.customerId, customerId))
        .orderBy(desc(serviceComplaints.reportedAt))
        .limit(100),
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.customerId, customerId), isNull(tasks.deletedAt)))
        .orderBy(desc(tasks.dueDate))
        .limit(100),
      canViewFinance
        ? db
            .select()
            .from(customerPayments)
            .where(eq(customerPayments.customerId, customerId))
            .orderBy(desc(customerPayments.paymentDate))
            .limit(100)
        : Promise.resolve([]),
      db
        .select({ comm: crmCommunications, authorName: users.fullName })
        .from(crmCommunications)
        .leftJoin(users, eq(crmCommunications.authorUserId, users.id))
        .where(eq(crmCommunications.customerId, customerId))
        .orderBy(desc(crmCommunications.communicationAt))
        .limit(100),
      db
        .select({ id: leads.id })
        .from(leads)
        .where(and(eq(leads.convertedCustomerId, customerId), isNull(leads.deletedAt))),
      db
        .select({ act: customerActivityLogs, actorName: users.fullName })
        .from(customerActivityLogs)
        .leftJoin(users, eq(customerActivityLogs.actorUserId, users.id))
        .where(eq(customerActivityLogs.customerId, customerId))
        .orderBy(desc(customerActivityLogs.createdAt))
        .limit(50),
      db
        .select({ id: auditLogs.id, action: auditLogs.action, actorName: users.fullName, createdAt: auditLogs.createdAt })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorUserId, users.id))
        .where(and(eq(auditLogs.entityType, 'customer'), eq(auditLogs.entityId, customerId)))
        .orderBy(desc(auditLogs.createdAt))
        .limit(40),
      db
        .select({ id: crmActivityLogs.id, action: crmActivityLogs.action, remarks: crmActivityLogs.remarks, actorName: users.fullName, createdAt: crmActivityLogs.createdAt })
        .from(crmActivityLogs)
        .leftJoin(users, eq(crmActivityLogs.actorUserId, users.id))
        .where(eq(crmActivityLogs.entityId, customerId))
        .orderBy(desc(crmActivityLogs.createdAt))
        .limit(40),
    ]);

    const siteIds = siteRows.map((s) => s.site.id);
    const elevatorRows =
      siteIds.length > 0
        ? await db
            .select({ elevator: elevators, siteName: sites.siteName })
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
            .limit(100)
        : Promise.resolve([]),
      elevatorIds.length > 0
        ? db
            .select({ elevatorId: amcContractElevators.elevatorId, status: amcContracts.status })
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
                inArray(leadFollowUps.leadId, leadLinkRows.map((l) => l.id)),
              )
            : eq(leadFollowUps.customerId, customerId),
        )
        .orderBy(desc(leadFollowUps.scheduledAt))
        .limit(100),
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

    const invoiceDocs = canViewFinance
      ? docRows.filter((d) => d.documentType === 'invoice')
      : [];
    const quotations = docRows.filter((d) => d.documentType === 'estimate');
    const orders = docRows.filter(
      (d) => d.documentType === 'contract' || d.documentType === 'work_order',
    );

    const totalSales = canViewFinance
      ? orders
          .filter((o) => o.status !== 'cancelled')
          .reduce((s, o) => s + Number(o.totalAmount || 0), 0)
      : 0;
    const totalInvoiced = invoiceDocs
      .filter((i) => i.status !== 'cancelled' && i.status !== 'draft')
      .reduce((s, i) => s + Number(i.totalAmount || 0), 0);
    const totalPaidOnInv = invoiceDocs
      .filter((i) => i.status !== 'cancelled')
      .reduce((s, i) => s + Number(i.paidAmount || 0), 0);
    const totalReceivedPayments = paymentRows.reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalReceived = canViewFinance ? Math.max(totalReceivedPayments, totalPaidOnInv) : 0;
    const totalOutstanding = canViewFinance ? Math.max(0, totalInvoiced - totalPaidOnInv) : 0;
    const advancePayments = canViewFinance ? Math.max(0, totalReceivedPayments - totalInvoiced) : 0;

    const timeline = [
      ...custActRows.map((r) => ({
        id: r.act.id,
        entityType: r.act.entityType,
        entityId: r.act.entityId,
        action: r.act.action,
        actorName: r.actorName ?? null,
        remarks: r.act.remarks ?? null,
        createdAt: r.act.createdAt.toISOString(),
      })),
      ...crmLogRows.map((r) => ({
        id: r.id,
        entityType: 'crm',
        entityId: null,
        action: r.action,
        actorName: r.actorName ?? null,
        remarks: r.remarks ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      ...auditRows.map((r) => ({
        id: r.id,
        entityType: 'customer',
        entityId: customerId,
        action: r.action,
        actorName: r.actorName ?? null,
        remarks: null,
        createdAt: r.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const baseCustomerItem: CustomerItem = {
      id: cust.id,
      customerCode: cust.customerCode,
      companyName: cust.companyName,
      customerType: cust.customerType,
      customerCategory: cust.customerCategory,
      customerStatus: cust.customerStatus,
      registrationDate: cust.registrationDate,
      contactPersonName: cust.contactPersonName,
      contactDesignation: cust.contactDesignation,
      gstin: cust.gstin,
      pan: cust.pan,
      businessRegDetails: cust.businessRegDetails,
      taxCategory: cust.taxCategory,
      primaryPhone: cust.primaryPhone,
      alternatePhone: cust.alternatePhone,
      whatsappNumber: cust.whatsappNumber,
      email: cust.email,
      alternateEmail: cust.alternateEmail,
      preferredMethod: cust.preferredMethod,
      billingAddress: cust.billingAddress,
      communicationAddress: cust.communicationAddress,
      sameAsBillingAddress: cust.sameAsBillingAddress,
      city: cust.city,
      state: cust.state,
      postalCode: cust.postalCode,
      country: cust.country,
      accountManagerEmployeeId: cust.accountManagerEmployeeId,
      accountManagerName: custRow.accountManagerName ?? null,
      customerSource: cust.customerSource,
      profilePhotoMediaId: cust.profilePhotoMediaId,
      companyLogoMediaId: cust.companyLogoMediaId,
      notes: cust.notes,
      isActive: cust.isActive,
      isArchived: cust.isArchived,
      archivedAt: cust.archivedAt ? cust.archivedAt.toISOString() : null,
      archiveReason: cust.archiveReason,
      sitesCount: siteRows.length,
      elevatorsCount: elevatorRows.length,
      createdAt: cust.createdAt.toISOString(),
    };

    const maskedCustomer = scope ? maskCustomerItem(scope, baseCustomerItem) : baseCustomerItem;

    return {
      customer: maskedCustomer,
      permissions: {
        canViewFinance,
        canViewTaxIdentity,
        canViewConfidentialDocs,
      },
      overviewCards: {
        totalSites: siteRows.length,
        totalElevators: elevatorRows.length,
        activeAmcContracts: amcRows.filter((a) => a.status === 'active').length,
        totalComplaints: complaintRows.length,
        openComplaints: complaintRows.filter((c) => c.status !== 'resolved' && c.status !== 'closed').length,
        totalQuotations: quotations.length,
        totalInvoices: invoiceDocs.length,
        outstandingAmount: totalOutstanding,
      },
      financialSummary: {
        totalSales,
        totalInvoiced,
        totalReceived,
        totalOutstanding,
        advancePayments,
        creditBalance: advancePayments,
        lastPaymentDate: paymentRows[0]?.paymentDate ?? null,
        lastInvoiceDate: invoiceDocs[0]?.issueDate ?? null,
      },
      addresses: addressRows.map((a) => ({
        id: a.id,
        customerId: a.customerId,
        addressType: a.addressType,
        addressLine1: a.addressLine1,
        addressLine2: a.addressLine2,
        area: a.area,
        city: a.city,
        district: a.district,
        state: a.state,
        postalCode: a.postalCode,
        country: a.country,
        isPrimary: a.isPrimary,
      })),
      statusHistory: statusHistRows.map((r) => ({
        id: r.hist.id,
        customerId: r.hist.customerId,
        previousStatus: r.hist.previousStatus,
        newStatus: r.hist.newStatus,
        reason: r.hist.reason,
        changedByName: r.changedByName ?? null,
        changedAt: r.hist.changedAt.toISOString(),
      })),
      contacts: contactRows.map(({ contact: c, siteName }) => ({
        id: c.id,
        contactCode: c.contactCode,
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
        isArchived: c.isArchived,
        remarks: c.remarks,
      })),
      sites: siteRows.map(({ site: s, siteManagerName }) => ({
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
        siteManagerEmployeeId: s.siteManagerEmployeeId,
        siteManagerName: siteManagerName ?? null,
        remarks: s.remarks,
        isActive: s.isActive,
        isArchived: s.isArchived,
        elevatorsCount: elevBySite.get(s.id) ?? 0,
      })),
      elevators: elevatorRows.map(({ elevator: e, siteName }) => ({
        id: e.id,
        elevatorCode: e.elevatorCode,
        siteId: e.siteId,
        siteName,
        customerId: cust.id,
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
        controllerDetails: e.controllerDetails,
        installationDate: e.installationDate,
        warrantyStartDate: e.warrantyStartDate,
        warrantyExpiryDate: e.warrantyExpiryDate,
        currentCondition: e.currentCondition,
        existingMaintenanceProvider: e.existingMaintenanceProvider,
        technicalRemarks: e.technicalRemarks,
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
      quotations: quotations.map((q) => ({
        id: q.id,
        documentNumber: q.documentNumber,
        subject: q.subject,
        issueDate: q.issueDate,
        totalAmount: canViewFinance ? q.totalAmount : '0.00',
        status: q.status,
      })),
      orders: orders.map((o) => ({
        id: o.id,
        documentNumber: o.documentNumber,
        documentType: o.documentType,
        subject: o.subject,
        issueDate: o.issueDate,
        totalAmount: canViewFinance ? o.totalAmount : '0.00',
        status: o.status,
      })),
      invoices: invoiceDocs.map((inv) => ({
        id: inv.id,
        documentNumber: inv.documentNumber,
        subject: inv.subject,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        totalAmount: inv.totalAmount,
        paidAmount: inv.paidAmount,
        outstandingAmount: Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)).toFixed(2),
        status: inv.status,
      })),
      amcContracts: amcRows.map((a) => ({
        id: a.id,
        contractNumber: a.contractNumber,
        planType: a.planType,
        startDate: a.startDate,
        endDate: a.endDate,
        contractValue: canViewFinance ? a.contractValue : '0.00',
        status: a.status,
      })),
      serviceHistory: serviceHistoryRows.map((r) => ({
        id: r.sh.id,
        elevatorId: r.sh.elevatorId,
        elevatorCode: r.elevatorCode,
        elevatorName: r.elevatorName,
        siteName: r.siteName,
        customerName: cust.companyName,
        serviceDate: r.sh.serviceDate,
        serviceType: r.sh.serviceType,
        technicianEmployeeId: r.sh.technicianEmployeeId,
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
      documents: custDocRows.map((r) => ({
        id: r.doc.id,
        documentCode: r.doc.documentCode,
        customerId: r.doc.customerId,
        customerName: cust.companyName,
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
