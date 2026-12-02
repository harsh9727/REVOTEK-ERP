import {
  type AssignLeadInput,
  type CreateAmcOpportunityInput,
  type CreateCrmCommunicationInput,
  type CreateCrmSiteVisitInput,
  type CreateCrmTaskLinkInput,
  type CreateEnquiryInput,
  type CreateFollowUpInput,
  type CreateLeadInput,
  type CreateLeadSourceInput,
  type CreateOpportunityInput,
  type CreateServiceCatalogueInput,
  type CrmDashboardQuery,
  type CrmReportQuery,
  type CrmSettingsInput,
  type ListLeadsQuery,
  type PaginationMeta,
  type UpdateAmcOpportunityInput,
  type UpdateCrmSiteVisitInput,
  type UpdateEnquiryInput,
  type UpdateFollowUpInput,
  type UpdateLeadStageInput,
  type UpdateOpportunityInput,
  type UpdateOpportunityStageInput,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import { tasks, taskStatusHistory, taskAssignments } from '../../db/schema/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { adminRepository } from '../admin/admin.repository.js';
import type { AuthContext } from '../auth/auth.context.js';
import { generateNextTaskNumber } from '../tasks/tasks.repository.js';
import { crmAnalyticsRepository } from './crm-analytics.repository.js';
import { crmOpsRepository } from './crm-ops.repository.js';
import { crmRepository } from './crm.repository.js';
import {
  assertCanAccessCrmRecord,
  notifyUsersForCrmEvent,
  recordCrmAuditEntry,
  resolveCrmAccessScope,
} from './crm.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

const DEFAULT_CRM_SETTINGS: CrmSettingsInput = {
  checkDuplicatePhone: true,
  checkDuplicateEmail: true,
  checkDuplicateCompany: false,
  autoAlertOverdueFollowUps: true,
};

export const crmService = {
  async getDashboard(query: CrmDashboardQuery, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmAnalyticsRepository.getDashboard(query, scope);
  },

  async listLeadSources() {
    return crmRepository.listLeadSources();
  },

  async createLeadSource(input: CreateLeadSourceInput, meta: ActorMeta) {
    if (await crmRepository.findLeadSourceByCodeOrName(input.code, input.name)) {
      throw new ConflictError('Lead source code or name already exists');
    }
    const created = await crmRepository.createLeadSource(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'lead_source',
      entityId: created!.id,
      action: 'crm.source_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listLeads(
    query: ListLeadsQuery,
    auth?: AuthContext,
  ): Promise<{ items: Awaited<ReturnType<typeof crmRepository.listLeads>>['items']; pagination: PaginationMeta }> {
    const scope = auth ? await resolveCrmAccessScope(auth) : undefined;
    const { items, totalItems } = await crmRepository.listLeads(query, scope);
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

  async getLeadDetail(leadId: string, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    const raw = await crmRepository.findLeadById(leadId);
    if (!raw) throw new NotFoundError('Lead not found');
    assertCanAccessCrmRecord(scope, {
      createdBy: raw.createdBy,
      assignedEmployeeId: raw.assignedEmployeeId,
    });
    const detail = await crmRepository.findLeadDetailById(leadId);
    if (!detail) throw new NotFoundError('Lead not found');
    return detail;
  },

  async createLead(input: CreateLeadInput, meta: ActorMeta) {
    if (!input.ignoreDuplicateWarning) {
      const settings = await this.getSettings().catch(() => DEFAULT_CRM_SETTINGS);
      if (
        await crmRepository.findDuplicateOpenLead(
          input.phone,
          input.buildingName,
          settings.checkDuplicateEmail ? input.email : null,
          settings.checkDuplicateCompany ? input.companyName : null,
        )
      ) {
        throw new ConflictError('An open lead already exists for this phone number / email / site');
      }
    }
    const created = await crmRepository.createLead(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'lead',
      entityId: created!.id,
      action: 'crm.lead_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    if (input.assignedEmployeeId) {
      await notifyUsersForCrmEvent({
        employeeIds: [input.assignedEmployeeId],
        title: `New Lead Assigned: ${created!.leadNumber}`,
        message: `${created!.contactName} (${created!.phone}) — ${created!.requirementType}`,
        actionPath: `/crm/leads?leadId=${created!.id}`,
      });
    }
    return created;
  },

  async assignLead(leadId: string, input: AssignLeadInput, meta: ActorMeta) {
    const existing = await crmRepository.findLeadById(leadId);
    if (!existing) throw new NotFoundError('Lead not found');

    const updated = await crmRepository.assignLead(leadId, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'lead',
      entityId: leadId,
      action: existing.assignedEmployeeId ? 'crm.lead_reassign' : 'crm.lead_assign',
      actorUserId: meta.actorUserId,
      previousValue: { assignedEmployeeId: existing.assignedEmployeeId },
      newValue: { assignedEmployeeId: input.assignedEmployeeId },
      remarks: input.reason || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });

    await notifyUsersForCrmEvent({
      employeeIds: [input.assignedEmployeeId],
      title: `Lead ${existing.assignedEmployeeId ? 'Reassigned' : 'Assigned'}: ${existing.leadNumber}`,
      message: `${existing.contactName} (${existing.phone})`,
      actionPath: `/crm/leads?leadId=${leadId}`,
    });
    return updated;
  },

  async updateLeadStage(leadId: string, input: UpdateLeadStageInput, meta: ActorMeta) {
    const existing = await crmRepository.findLeadById(leadId);
    if (!existing) throw new NotFoundError('Lead not found');

    if (meta.auth) {
      const scope = await resolveCrmAccessScope(meta.auth);
      assertCanAccessCrmRecord(scope, {
        createdBy: existing.createdBy,
        assignedEmployeeId: existing.assignedEmployeeId,
      });
    }

    if (
      (input.stage === 'lost' || input.stage === 'not_interested') &&
      (!input.lostReason || input.lostReason.trim().length < 3)
    ) {
      throw new BadRequestError('A lost reason is required when marking a lead as lost');
    }

    if (existing.convertedCustomerId && (input.stage === 'lost' || input.stage === 'not_interested')) {
      throw new BadRequestError('Converted leads cannot be marked as lost');
    }

    const updated = await crmRepository.updateLeadStage(
      leadId,
      input.stage,
      input.lostReason || null,
      meta.actorUserId,
      input,
    );

    await recordCrmAuditEntry({
      entityType: 'lead',
      entityId: leadId,
      action: 'crm.lead_stage_update',
      actorUserId: meta.actorUserId,
      previousValue: { stage: existing.stage },
      newValue: { stage: input.stage, lostReason: input.lostReason },
      remarks: input.lostReason || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listEnquiries(filters: { leadId?: string; customerId?: string; stage?: string }, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmRepository.listEnquiries(filters, scope);
  },

  async createEnquiry(input: CreateEnquiryInput, meta: ActorMeta) {
    const created = await crmRepository.createEnquiry(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_enquiry',
      entityId: created.id,
      action: 'crm.enquiry_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.assignedEmployeeId) {
      await notifyUsersForCrmEvent({
        employeeIds: [input.assignedEmployeeId],
        title: `New Enquiry Assigned: ${created.enquiryNumber}`,
        message: `${created.contactPerson} — ${created.enquiryType}`,
        actionPath: '/crm/enquiries',
      });
    }
    return created;
  },

  async updateEnquiry(id: string, input: UpdateEnquiryInput, meta: ActorMeta) {
    const updated = await crmRepository.updateEnquiry(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_enquiry',
      entityId: id,
      action: 'crm.enquiry_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listOpportunities(filters: { leadId?: string; customerId?: string; stage?: string }, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmRepository.listOpportunities(filters, scope);
  },

  async createOpportunity(input: CreateOpportunityInput, meta: ActorMeta) {
    const created = await crmRepository.createOpportunity(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_opportunity',
      entityId: created.id,
      action: 'crm.opportunity_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateOpportunity(id: string, input: UpdateOpportunityInput, meta: ActorMeta) {
    const updated = await crmRepository.updateOpportunity(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_opportunity',
      entityId: id,
      action: 'crm.opportunity_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async updateOpportunityStage(id: string, input: UpdateOpportunityStageInput, meta: ActorMeta) {
    if (input.stage === 'won' && meta.auth) {
      const scope = await resolveCrmAccessScope(meta.auth);
      if (!scope.canApproveWon) {
        throw new ForbiddenError('Only Sales Managers or authorized approvers can finalize Won opportunities.');
      }
    }
    const updated = await crmRepository.updateOpportunityStage(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_opportunity',
      entityId: id,
      action: 'crm.opportunity_stage_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      remarks: input.remarks || input.lostReason || null,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.stage === 'won' || input.stage === 'lost') {
      await notifyUsersForCrmEvent({
        roleCodes: ['sales_manager', 'ceo_super_admin'],
        severity: input.stage === 'won' ? 'info' : 'warning',
        title: `Opportunity ${input.stage.toUpperCase()}: ${updated.opportunityNumber}`,
        message: `${updated.opportunityName} (${input.lostReason || updated.orderConfirmationRef || ''})`,
        actionPath: '/crm/opportunities',
      });
    }
    return updated;
  },

  async listFollowUps(
    filters?: { leadId?: string; customerId?: string; bucket?: string; status?: string },
    auth?: AuthContext,
  ) {
    const scope = auth ? await resolveCrmAccessScope(auth) : undefined;
    return crmRepository.listFollowUps(filters, scope);
  },

  async createFollowUp(input: CreateFollowUpInput, meta: ActorMeta) {
    if (input.leadId) {
      const lead = await crmRepository.findLeadById(input.leadId);
      if (!lead) throw new NotFoundError('Lead not found');
    } else if (!input.customerId && !input.enquiryId && !input.opportunityId) {
      throw new BadRequestError('Link follow-up to a Lead, Enquiry, Opportunity, or Customer.');
    }

    const created = await crmRepository.createFollowUp(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'lead_follow_up',
      entityId: created.id,
      action: 'crm.follow_up_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateFollowUp(id: string, input: UpdateFollowUpInput, meta: ActorMeta) {
    const updated = await crmRepository.updateFollowUp(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'lead_follow_up',
      entityId: id,
      action: input.status === 'completed' ? 'crm.follow_up_complete' : 'crm.follow_up_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listSiteVisits(filters: { leadId?: string; customerId?: string; status?: string }, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmOpsRepository.listSiteVisits(filters, scope);
  },

  async createSiteVisit(input: CreateCrmSiteVisitInput, meta: ActorMeta) {
    const created = await crmOpsRepository.createSiteVisit(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_site_visit',
      entityId: created.id,
      action: 'crm.site_visit_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.assignedEmployeeId) {
      await notifyUsersForCrmEvent({
        employeeIds: [input.assignedEmployeeId],
        title: `Site Visit Scheduled: ${created.visitNumber}`,
        message: `${created.visitDate} ${created.visitTime ?? ''} (${created.purpose})`,
        actionPath: '/crm/site-visits',
      });
    }
    return created;
  },

  async updateSiteVisit(id: string, input: UpdateCrmSiteVisitInput, meta: ActorMeta) {
    const updated = await crmOpsRepository.updateSiteVisit(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_site_visit',
      entityId: id,
      action: 'crm.site_visit_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async listCommunications(filters: { leadId?: string; customerId?: string }, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmOpsRepository.listCommunications(filters, scope);
  },

  async createCommunication(input: CreateCrmCommunicationInput, meta: ActorMeta) {
    const scope = meta.auth ? await resolveCrmAccessScope(meta.auth) : null;
    const created = await crmOpsRepository.createCommunication(
      input,
      scope?.ownEmployeeId ?? null,
      meta.actorUserId,
    );
    await recordCrmAuditEntry({
      entityType: 'crm_communication',
      entityId: created.id,
      action: 'crm.communication_log',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async listServiceCatalogue() {
    return crmOpsRepository.listServiceCatalogue();
  },

  async createServiceCatalogueItem(input: CreateServiceCatalogueInput, meta: ActorMeta) {
    return crmOpsRepository.createServiceCatalogueItem(input, meta.actorUserId);
  },

  async listAmcOpportunities(auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmOpsRepository.listAmcOpportunities(scope);
  },

  async createAmcOpportunity(input: CreateAmcOpportunityInput, meta: ActorMeta) {
    const created = await crmOpsRepository.createAmcOpportunity(input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_amc_opportunity',
      entityId: created.id,
      action: 'crm.amc_opportunity_create',
      actorUserId: meta.actorUserId,
      newValue: created,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updateAmcOpportunity(id: string, input: UpdateAmcOpportunityInput, meta: ActorMeta) {
    const updated = await crmOpsRepository.updateAmcOpportunity(id, input, meta.actorUserId);
    await recordCrmAuditEntry({
      entityType: 'crm_amc_opportunity',
      entityId: id,
      action: 'crm.amc_opportunity_update',
      actorUserId: meta.actorUserId,
      newValue: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async syncUpcomingAmcRenewals(meta: ActorMeta) {
    return crmOpsRepository.syncUpcomingAmcRenewals(meta.actorUserId);
  },

  async createLinkedTask(input: CreateCrmTaskLinkInput, meta: ActorMeta) {
    const db = getDb();
    return db.transaction(async (tx) => {
      const taskNumber = await generateNextTaskNumber(tx);
      const status = input.assignedEmployeeId ? 'assigned' : 'new';
      const [created] = await tx
        .insert(tasks)
        .values({
          taskNumber,
          title: input.title,
          description: input.description || null,
          taskCategory: input.taskType === 'site_survey' || input.taskType === 'technical_inspection' ? 'field_service' : 'office',
          taskType: input.taskType,
          priority: input.priority,
          status,
          source: 'followup',
          leadId: input.leadId || null,
          enquiryId: input.enquiryId || null,
          opportunityId: input.opportunityId || null,
          customerId: input.customerId || null,
          siteId: input.siteId || null,
          followUpId: input.followUpId || null,
          crmSiteVisitId: input.crmSiteVisitId || null,
          amcOpportunityId: input.amcOpportunityId || null,
          dueDate: input.dueDate,
          teamLeaderEmployeeId: input.assignedEmployeeId || null,
          createdBy: meta.actorUserId,
          updatedBy: meta.actorUserId,
        })
        .returning();

      if (input.assignedEmployeeId) {
        await tx.insert(taskAssignments).values({
          taskId: created!.id,
          employeeId: input.assignedEmployeeId,
          role: 'lead',
          isPrimary: true,
          assignedBy: meta.actorUserId,
        });
      }
      await tx.insert(taskStatusHistory).values({
        taskId: created!.id,
        fromStatus: null,
        toStatus: status,
        remarks: 'Created directly from CRM',
        changedByUserId: meta.actorUserId,
      });

      return created!;
    });
  },

  async getSettings(): Promise<CrmSettingsInput> {
    return adminRepository.getSetting('crm_settings', DEFAULT_CRM_SETTINGS);
  },

  async updateSettings(input: CrmSettingsInput, meta: ActorMeta): Promise<CrmSettingsInput> {
    return adminRepository.upsertSetting(
      'crm_settings',
      input,
      'Revotek CRM duplicate checks & follow-up automation rules',
      meta.actorUserId,
    );
  },

  async generateReport(query: CrmReportQuery, auth: AuthContext) {
    const scope = await resolveCrmAccessScope(auth);
    return crmAnalyticsRepository.generateReport(query, scope);
  },
};
