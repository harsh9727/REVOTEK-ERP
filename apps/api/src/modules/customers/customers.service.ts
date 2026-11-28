import type {
  CreateCustomerContactInput,
  CreateCustomerInput,
  CreateElevatorInput,
  CreateServiceHistoryInput,
  CreateSiteInput,
  ListCustomersQuery,
  PaginationMeta,
} from '@revotek/shared';
import { ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { customersRepository } from './customers.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const customersService = {
  async listCustomers(
    query: ListCustomersQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof customersRepository.listCustomers>>['items']; pagination: PaginationMeta }> {
    const { items, totalItems } = await customersRepository.listCustomers(query);
    return {
      items,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
      },
    };
  },

  async createCustomer(input: CreateCustomerInput, meta: ActorMeta) {
    if (await customersRepository.findCustomerByPhone(input.primaryPhone)) {
      throw new ConflictError('A customer with this primary phone already exists');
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

  async convertLead(leadId: string, meta: ActorMeta) {
    const res = await customersRepository.convertLeadToCustomerTransaction(
      leadId,
      meta.actorUserId,
    );
    if (res.status === 'not_found') throw new NotFoundError('Lead not found');
    if (res.status === 'already_converted') {
      throw new ConflictError('This lead has already been converted to a customer');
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

  async listContacts() {
    return customersRepository.listContacts();
  },

  async createContact(input: CreateCustomerContactInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    return customersRepository.createContact(input, meta.actorUserId);
  },

  async listSites() {
    return customersRepository.listSites();
  },

  async createSite(input: CreateSiteInput, meta: ActorMeta) {
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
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

  async listElevators() {
    return customersRepository.listElevators();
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

  async listServiceHistory() {
    return customersRepository.listServiceHistory();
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
};
