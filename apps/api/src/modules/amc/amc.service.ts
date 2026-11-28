import type {
  CreateAmcContractInput,
  ListAmcContractsQuery,
  PaginationMeta,
  RenewAmcContractInput,
  UpdateAmcVisitInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { customersRepository } from '../customers/customers.repository.js';
import { amcRepository } from './amc.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const amcService = {
  async listContracts(
    query: ListAmcContractsQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof amcRepository.listContracts>>['items']; pagination: PaginationMeta }> {
    const { items, totalItems } = await amcRepository.listContracts(query);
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

  async createContract(input: CreateAmcContractInput, meta: ActorMeta) {
    if (input.startDate >= input.endDate) {
      throw new BadRequestError('AMC end date must be after start date');
    }
    if (!(await customersRepository.findCustomerById(input.customerId))) {
      throw new NotFoundError('Customer not found');
    }
    if (!(await customersRepository.findSiteById(input.siteId))) {
      throw new NotFoundError('Site not found');
    }

    const contractId = await amcRepository.createContractWithVisitsTransaction(
      input,
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_create',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return amcRepository.findContractById(contractId);
  },

  async renewContract(contractId: string, input: RenewAmcContractInput, meta: ActorMeta) {
    if (input.startDate >= input.endDate) {
      throw new BadRequestError('Renewal end date must be after start date');
    }
    const existing = await amcRepository.findContractById(contractId);
    if (!existing) throw new NotFoundError('AMC contract not found');
    if (existing.status === 'renewed' || existing.status === 'cancelled') {
      throw new ConflictError(`Cannot renew an AMC contract in ${existing.status} state`);
    }

    const newId = await amcRepository.renewContract(contractId, input, meta.actorUserId);
    if (!newId) throw new NotFoundError('AMC contract not found');

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_renew',
      entityType: 'amc_contract',
      entityId: newId,
      beforeData: { oldContractId: contractId },
      afterData: { newContractId: newId, endDate: input.endDate },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    return amcRepository.findContractById(newId);
  },

  async listVisits() {
    return amcRepository.listVisits();
  },

  async updateVisit(visitId: string, input: UpdateAmcVisitInput, meta: ActorMeta) {
    const updated = await amcRepository.updateVisit(visitId, input, meta.actorUserId);
    if (!updated) throw new NotFoundError('AMC visit not found');
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.visit_update',
      entityType: 'amc_visit',
      entityId: visitId,
      afterData: updated,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },
};
