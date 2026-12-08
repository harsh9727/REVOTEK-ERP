import type {
  ArchiveCustomerInput,
  ChangeCustomerStatusInput,
  ConvertLeadOptionsInput,
  CreateCustomerAddressInput,
  CreateCustomerContactInput,
  CreateCustomerDocumentInput,
  CreateCustomerInput,
  CreateElevatorInput,
  CreateServiceHistoryInput,
  CreateSiteInput,
  CustomerBulkOperationInput,
  CustomerDashboardQuery,
  CustomerReportQuery,
  CustomerSettingsInput,
  ListCustomerSubResourceQuery,
  ListCustomersQuery,
  PaginationMeta,
} from '@revotek/shared';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors/app-error.js';
import { getDb } from '../../db/index.js';
import { customerDocuments } from '../../db/schema/index.js';
import { eq } from 'drizzle-orm';
import { mediaService } from '../media/media.service.js';
import { adminRepository } from '../admin/admin.repository.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { customersAnalyticsRepository } from './customers-analytics.repository.js';
import { customersOpsRepository } from './customers-ops.repository.js';
import { customersRepository } from './customers.repository.js';
import {
  assertCanAccessCustomerId,
  assertCanAccessCustomerRecord,
  getTechnicianCustomerIds,
  resolveCustomerAccessScope,
} from './customers.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

const CUSTOMER_SETTINGS_KEY = 'customer_settings';
const DEFAULT_CUSTOMER_SETTINGS: CustomerSettingsInput = {
  checkDuplicatePhone: true,
  checkDuplicateGstin: true,
  checkDuplicateCompany: false,
  autoAlertAmcExpiryDays: 30,
  customCustomerTypes: [],
};

function makePagination(page: number, pageSize: number, totalItems: number): PaginationMeta {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
  };
}

export const customersService = {
  async getDashboard(query: CustomerDashboardQuery, auth: AuthContext) {
    const scope = await resolveCustomerAccessScope(auth);
    return customersAnalyticsRepository.getDashboard(query, scope);
  },

  async generateReport(query: CustomerReportQuery, auth: AuthContext) {
    const scope = await resolveCustomerAccessScope(auth);
    return customersAnalyticsRepository.generateReport(query, scope);
  },

  async getSettings(): Promise<CustomerSettingsInput> {
    return adminRepository.getSetting(CUSTOMER_SETTINGS_KEY, DEFAULT_CUSTOMER_SETTINGS);
  },

  async updateSettings(input: CustomerSettingsInput, meta: ActorMeta) {
    await adminRepository.upsertSetting(
      CUSTOMER_SETTINGS_KEY,
      input,
      'Customer master configurable types & duplicate detection rules',
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.settings_update',
      entityType: 'system_setting',
      entityId: CUSTOMER_SETTINGS_KEY,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return input;
  },

  async listCustomers(
    query: ListCustomersQuery,
    auth?: AuthContext,
  ): Promise<{ items: Awaited<ReturnType<typeof customersRepository.listCustomers>>['items']; pagination: PaginationMeta }> {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const { items, totalItems } = await customersRepository.listCustomers(query, scope);
    return {
      items,
      pagination: makePagination(query.page, query.pageSize, totalItems),
    };
  },

  async createCustomer(input: CreateCustomerInput, meta: ActorMeta) {
    if (await customersRepository.findCustomerByPhone(input.primaryPhone)) {
      throw new ConflictError('A customer with this primary phone already exists');
    }
    if (!input.ignoreDuplicateWarning && (input.gstin || input.companyName)) {
      const settings = await this.getSettings();
      if (settings.checkDuplicateGstin || settings.checkDuplicateCompany) {
        const dup = await customersRepository.findDuplicateCustomer({
          gstin: settings.checkDuplicateGstin ? input.gstin : undefined,
          companyName: settings.checkDuplicateCompany ? input.companyName : undefined,
        });
        if (dup) {
          throw new ConflictError(
            `Potential duplicate customer ${dup.customerCode} (${dup.companyName}) found. Enable override to proceed.`,
          );
        }
      }
    }
    const created = await customersRepository.createCustomer(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.create',
      entityType: 'customer',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async getCustomer360Profile(customerId: string, auth?: AuthContext) {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const profile = await customersRepository.getCustomer360Profile(customerId, scope);
    if (!profile) throw new NotFoundError('Customer not found');
    return profile;
  },

  async changeStatus(customerId: string, input: ChangeCustomerStatusInput, meta: ActorMeta) {
    if (!meta.auth) throw new ValidationError('Authentication context missing');
    const scope = await resolveCustomerAccessScope(meta.auth);
    const { previousStatus, updated } = await customersOpsRepository.changeStatus(
      customerId,
      input,
      meta.actorUserId,
      scope,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.status_change',
      entityType: 'customer',
      entityId: customerId,
      beforeData: { customerStatus: previousStatus },
      afterData: { customerStatus: input.status, reason: input.reason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveCustomer(customerId: string, input: ArchiveCustomerInput, meta: ActorMeta) {
    if (meta.auth) {
      const scope = await resolveCustomerAccessScope(meta.auth);
      await assertCanAccessCustomerId(scope, customerId);
    }
    const updated = await customersOpsRepository.archiveCustomer(customerId, input.reason, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.archive',
      entityType: 'customer',
      entityId: customerId,
      afterData: { isArchived: true, reason: input.reason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async restoreCustomer(customerId: string, meta: ActorMeta) {
    const updated = await customersOpsRepository.restoreCustomer(customerId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.restore',
      entityType: 'customer',
      entityId: customerId,
      afterData: { isArchived: false, isActive: true },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async executeBulkOperation(input: CustomerBulkOperationInput, meta: ActorMeta) {
    if (!meta.auth) throw new ValidationError('Authentication context missing');
    const scope = await resolveCustomerAccessScope(meta.auth);
    const result = await customersOpsRepository.executeBulkOperation(input, scope, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: `customers.bulk_${input.action}`,
      entityType: 'customer',
      entityId: null,
      afterData: result,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return result;
  },

  async listAddresses(customerId: string, auth?: AuthContext) {
    if (auth) {
      const scope = await resolveCustomerAccessScope(auth);
      await assertCanAccessCustomerId(scope, customerId);
    }
    return customersOpsRepository.listAddresses(customerId);
  },

  async createAddress(input: CreateCustomerAddressInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    return customersOpsRepository.createAddress(input, meta.actorUserId);
  },

  async convertLead(
    leadId: string,
    meta: ActorMeta,
    options?: Partial<ConvertLeadOptionsInput>,
  ) {
    const res = await customersRepository.convertLeadToCustomerTransaction(
      leadId,
      meta.actorUserId,
      options,
    );
    if (res.status === 'not_found') throw new NotFoundError('Lead not found');
    if (res.status === 'already_converted') {
      throw new ConflictError('This lead has already been converted to a customer');
    }
    if (res.status === 'invalid_stage') {
      throw new ValidationError('Lost or non-interested leads cannot be converted');
    }
    if (res.status === 'customer_not_found') {
      throw new NotFoundError('Selected existing customer was not found');
    }
    if (res.status === 'duplicate_customer_phone') {
      throw new ConflictError(
        `Customer ${res.existingCustomer.customerCode} (${res.existingCustomer.companyName}) already uses this phone number. Select that customer to link.`,
      );
    }
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customers.convert_lead',
      entityType: 'customer',
      entityId: res.customer.id,
      afterData: { leadId, customerCode: res.customer.customerCode },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res.customer;
  },

  async listContacts(query?: Partial<ListCustomerSubResourceQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const { items, totalItems } = await customersRepository.listContacts(query, scope);
    return {
      items,
      pagination: makePagination(query?.page ?? 1, query?.pageSize ?? 200, totalItems),
    };
  },

  async createContact(input: CreateCustomerContactInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    const created = await customersRepository.createContact(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customer_contacts.create',
      entityType: 'customer_contact',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async setPrimaryContact(contactId: string, meta: ActorMeta) {
    const updated = await customersOpsRepository.setPrimaryContact(contactId, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customer_contacts.set_primary',
      entityType: 'customer_contact',
      entityId: contactId,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async archiveContact(contactId: string, meta: ActorMeta) {
    return customersOpsRepository.archiveContact(contactId, meta.actorUserId);
  },

  async listSites(query?: Partial<ListCustomerSubResourceQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const { items, totalItems } = await customersRepository.listSites(query, scope);
    return {
      items,
      pagination: makePagination(query?.page ?? 1, query?.pageSize ?? 200, totalItems),
    };
  },

  async createSite(input: CreateSiteInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    if (await customersRepository.findDuplicateSite(input.customerId, input.siteName, input.city)) {
      throw new ConflictError(`Site '${input.siteName}' in ${input.city} already exists for this customer.`);
    }
    const created = await customersRepository.createSite(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'sites.create',
      entityType: 'site',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async archiveSite(siteId: string, meta: ActorMeta) {
    return customersOpsRepository.archiveSite(siteId, meta.actorUserId);
  },

  async restoreSite(siteId: string, meta: ActorMeta) {
    return customersOpsRepository.restoreSite(siteId, meta.actorUserId);
  },

  async getSiteDetail(siteId: string, auth?: AuthContext) {
    const site = await customersRepository.findSiteById(siteId);
    if (!site) throw new NotFoundError('Site not found');

    const [customer, siteElevators] = await Promise.all([
      customersRepository.findCustomerById(site.customerId),
      customersRepository.listElevators({ siteId, page: 1, pageSize: 100 }),
    ]);

    if (auth) {
      const scope = await resolveCustomerAccessScope(auth);
      assertCanAccessCustomerRecord(scope, {
        id: site.customerId,
        createdBy: (customer as { createdBy?: string | null } | null)?.createdBy ?? null,
        accountManagerEmployeeId: customer?.accountManagerEmployeeId ?? null,
      });
      if (!scope.isFullCustomerAdmin && !scope.permissions.has('sites.read') && !scope.permissions.has('customers.read')) {
        const assignedCustomerIds =
          scope.technicianCustomerIds ?? (await getTechnicianCustomerIds(scope.ownEmployeeId));
        if (!assignedCustomerIds.includes(site.customerId)) {
          throw new ForbiddenError('You do not have permission to view this site.');
        }
      }
    }

    return {
      ...site,
      customerName: customer?.companyName ?? null,
      elevators: siteElevators.items,
    };
  },

  async listElevators(query?: Partial<ListCustomerSubResourceQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const { items, totalItems } = await customersRepository.listElevators(query, scope);
    return {
      items,
      pagination: makePagination(query?.page ?? 1, query?.pageSize ?? 200, totalItems),
    };
  },

  async getElevatorDetail(elevatorId: string, auth?: AuthContext) {
    const elevator = await customersRepository.findElevatorById(elevatorId);
    if (!elevator) throw new NotFoundError('Elevator not found');

    const site = await customersRepository.findSiteById(elevator.siteId);
    if (!site) throw new NotFoundError('Parent site not found');

    const [customer, history] = await Promise.all([
      customersRepository.findCustomerById(site.customerId),
      customersRepository.listServiceHistory({ elevatorId, page: 1, pageSize: 20 }),
    ]);

    if (auth) {
      const scope = await resolveCustomerAccessScope(auth);
      assertCanAccessCustomerRecord(scope, {
        id: site.customerId,
        createdBy: (customer as { createdBy?: string | null } | null)?.createdBy ?? null,
        accountManagerEmployeeId: customer?.accountManagerEmployeeId ?? null,
      });
      if (
        !scope.isFullCustomerAdmin &&
        !scope.permissions.has('elevators.read') &&
        !scope.permissions.has('customers.read')
      ) {
        const assignedCustomerIds =
          scope.technicianCustomerIds ?? (await getTechnicianCustomerIds(scope.ownEmployeeId));
        if (!assignedCustomerIds.includes(site.customerId)) {
          throw new ForbiddenError('You do not have permission to view this elevator.');
        }
      }
    }

    return {
      ...elevator,
      siteName: site.siteName,
      siteAddress: site.address,
      customerId: site.customerId,
      customerName: customer?.companyName ?? null,
      serviceHistory: history.items,
    };
  },

  async createElevator(input: CreateElevatorInput, meta: ActorMeta) {
    if (!(await customersRepository.findSiteById(input.siteId))) {
      throw new NotFoundError('Site not found');
    }
    const created = await customersRepository.createElevator(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'elevators.create',
      entityType: 'elevator',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listServiceHistory(query?: Partial<ListCustomerSubResourceQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveCustomerAccessScope(auth) : undefined;
    const { items, totalItems } = await customersRepository.listServiceHistory(query, scope);
    return {
      items,
      pagination: makePagination(query?.page ?? 1, query?.pageSize ?? 200, totalItems),
    };
  },

  async createServiceHistory(input: CreateServiceHistoryInput, meta: ActorMeta) {
    if (!(await customersRepository.findElevatorById(input.elevatorId))) {
      throw new NotFoundError('Elevator not found');
    }
    const created = await customersRepository.createServiceHistory(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'elevators.service_history_create',
      entityType: 'elevator_service_history',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listDocuments(query: ListCustomerSubResourceQuery, auth: AuthContext) {
    const scope = await resolveCustomerAccessScope(auth);
    const { items, totalItems } = await customersOpsRepository.listDocuments(query, scope);
    return {
      items,
      pagination: makePagination(query.page, query.pageSize, totalItems),
    };
  },

  async createDocument(input: CreateCustomerDocumentInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    const created = await customersOpsRepository.createDocument(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'customer_documents.create',
      entityType: 'customer_document',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async archiveDocument(docId: string, meta: ActorMeta) {
    return customersOpsRepository.archiveDocument(docId, meta.actorUserId);
  },

  async getDocumentDownloadUrl(docId: string, auth: AuthContext, meta: ActorMeta) {
    const db = getDb();
    const [doc] = await db
      .select()
      .from(customerDocuments)
      .where(eq(customerDocuments.id, docId))
      .limit(1);
    if (!doc) throw new NotFoundError('Customer document not found');
    const scope = await resolveCustomerAccessScope(auth);
    await assertCanAccessCustomerId(scope, doc.customerId);
    if (doc.isConfidential && !scope.canViewConfidentialDocs) {
      throw new ForbiddenError('Confidential customer documents require customer_documents.manage permission.');
    }
    return mediaService.issueAuthorizedDownloadUrl(doc.mediaAssetId, meta);
  },

  async listActivityLogs(query: ListCustomerSubResourceQuery, auth: AuthContext) {
    const scope = await resolveCustomerAccessScope(auth);
    const { items, totalItems } = await customersOpsRepository.listActivityLogs(query, scope);
    return {
      items,
      pagination: makePagination(query.page, query.pageSize, totalItems),
    };
  },
};
