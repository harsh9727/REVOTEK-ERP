import type {
  CreateFollowUpInput,
  CreateLeadInput,
  CreateLeadSourceInput,
  ListLeadsQuery,
  PaginationMeta,
  UpdateLeadStageInput,
} from '@revotek/shared';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { crmRepository } from './crm.repository.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
}

export const crmService = {
  async listLeadSources() {
    return crmRepository.listLeadSources();
  },

  async createLeadSource(input: CreateLeadSourceInput, meta: ActorMeta) {
    if (await crmRepository.findLeadSourceByCodeOrName(input.code, input.name)) {
      throw new ConflictError('Lead source code or name already exists');
    }
    const created = await crmRepository.createLeadSource(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'crm.source_create',
      entityType: 'lead_source',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listLeads(
    query: ListLeadsQuery,
  ): Promise<{ items: Awaited<ReturnType<typeof crmRepository.listLeads>>['items']; pagination: PaginationMeta }> {
    const { items, totalItems } = await crmRepository.listLeads(query);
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

  async createLead(input: CreateLeadInput, meta: ActorMeta) {
    if (await crmRepository.findDuplicateOpenLead(input.phone, input.buildingName)) {
      throw new ConflictError('An open lead already exists for this phone number and site');
    }
    const created = await crmRepository.createLead(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'crm.lead_create',
      entityType: 'lead',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateLeadStage(leadId: string, input: UpdateLeadStageInput, meta: ActorMeta) {
    const existing = await crmRepository.findLeadById(leadId);
    if (!existing) throw new NotFoundError('Lead not found');

    if (input.stage === 'lost' && (!input.lostReason || input.lostReason.trim().length < 3)) {
      throw new BadRequestError('A lost reason is required when marking a lead as lost');
    }

    if (existing.convertedCustomerId && input.stage === 'lost') {
      throw new BadRequestError('Converted leads cannot be marked as lost');
    }

    const updated = await crmRepository.updateLeadStage(
      leadId,
      input.stage,
      input.lostReason || null,
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'crm.lead_stage_update',
      entityType: 'lead',
      entityId: leadId,
      beforeData: { stage: existing.stage },
      afterData: { stage: input.stage, lostReason: input.lostReason },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listFollowUps() {
    return crmRepository.listFollowUps();
  },

  async createFollowUp(input: CreateFollowUpInput, meta: ActorMeta) {
    const lead = await crmRepository.findLeadById(input.leadId);
    if (!lead) throw new NotFoundError('Lead not found');

    const created = await crmRepository.createFollowUp(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'crm.follow_up_create',
      entityType: 'lead_follow_up',
      entityId: created?.id ?? null,
      afterData: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },
};
