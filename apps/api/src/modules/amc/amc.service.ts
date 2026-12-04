import type {
  AmcCalendarQuery,
  AmcRenewalFollowupInput,
  AmcReportQuery,
  AmcSettingsInput,
  AmendAmcContractInput,
  AssignAmcVisitInput,
  CheckAmcCoverageQuery,
  CreateAmcBillingMilestoneInput,
  CreateAmcContractInput,
  CreateAmcPackageInput,
  GenerateAmcBillingMilestoneInvoiceInput,
  GenerateAmcVisitsInput,
  ListAmcBillingMilestonesQuery,
  ListAmcContractsQuery,
  ListAmcVisitsQuery,
  PaginationMeta,
  RenewAmcContractInput,
  TransitionAmcContractStatusInput,
  UpdateAmcContractInput,
  UpdateAmcPackageInput,
  UpdateAmcVisitInput,
} from '@revotek/shared';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { crudOpsService } from '../crud-ops/crud-ops.service.js';
import { customersRepository } from '../customers/customers.repository.js';
import { amcAnalyticsRepository } from './amc-analytics.repository.js';
import { amcOpsRepository } from './amc-ops.repository.js';
import { ensureAmcDefaults, getAmcSettings, saveAmcSettings } from './amc-seed.helper.js';
import { amcRepository } from './amc.repository.js';
import { canAccessAmcVisit, resolveAmcAccessScope } from './amc.scope.js';

interface ActorMeta {
  actorUserId: string;
  ipAddress: string | null;
  requestId: string;
  auth?: AuthContext;
}

export const amcService = {
  async listContracts(query: ListAmcContractsQuery, auth?: AuthContext) {
    await ensureAmcDefaults(auth?.user.id);
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    const { items, totalItems } = await amcRepository.listContracts(query, scope);
    const pagination: PaginationMeta = {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.max(1, Math.ceil(totalItems / query.pageSize)),
    };
    return { items, pagination };
  },

  async getContractDetail(contractId: string, auth?: AuthContext) {
    await ensureAmcDefaults(auth?.user.id);
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    return amcOpsRepository.getContractDetail(contractId, scope);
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

    const settings = await getAmcSettings();
    let finalInput = { ...input };
    if (
      input.discountType === 'percent' &&
      input.discountValue > settings.requireApprovalForDiscountPercentAbove &&
      meta.auth &&
      !meta.auth.permissions.includes('amc.approve') &&
      finalInput.status === 'active'
    ) {
      finalInput = { ...finalInput, status: 'pending_approval' };
    }

    const contractId = await amcRepository.createContractWithVisitsTransaction(
      finalInput,
      meta.actorUserId,
    );

    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_create',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: finalInput,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return amcRepository.findContractById(contractId);
  },

  async updateContract(contractId: string, input: UpdateAmcContractInput, meta: ActorMeta) {
    const scope = meta.auth ? await resolveAmcAccessScope(meta.auth) : undefined;
    if (scope && !scope.isFullAmcAccess) {
      await amcOpsRepository.getContractDetail(contractId, scope);
    }
    const updated = await amcOpsRepository.updateContract(contractId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_update',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async transitionContractStatus(
    contractId: string,
    input: TransitionAmcContractStatusInput,
    meta: ActorMeta,
  ) {
    const updated = await amcOpsRepository.transitionContractStatus(
      contractId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_status_change',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  async amendContract(contractId: string, input: AmendAmcContractInput, meta: ActorMeta) {
    const amendment = await amcOpsRepository.amendContract(contractId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.contract_amend',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return amendment;
  },

  async deleteContract(contractId: string, meta: ActorMeta) {
    return crudOpsService.safeDeleteAmcContract(contractId, {
      actorUserId: meta.actorUserId,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
  },

  async renewContract(contractId: string, input: RenewAmcContractInput, meta: ActorMeta) {
    if (input.startDate >= input.endDate) {
      throw new BadRequestError('Renewal end date must be after start date');
    }
    const existing = await amcRepository.findContractById(contractId);
    if (!existing) throw new NotFoundError('AMC contract not found');
    if (['renewed', 'cancelled', 'terminated'].includes(existing.status)) {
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

  async generateContractVisits(
    contractId: string,
    input: GenerateAmcVisitsInput,
    meta: ActorMeta,
  ) {
    const result = await amcRepository.generateVisitsForContract(
      contractId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.visits_generate',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: { ...input, ...result },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return result;
  },

  async listVisits(query?: Partial<ListAmcVisitsQuery>, auth?: AuthContext) {
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    const { items, totalItems } = await amcRepository.listVisits(query, scope);
    if (query?.page || query?.pageSize) {
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 50;
      return {
        items,
        pagination: {
          page,
          pageSize,
          totalItems,
          totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
        },
      };
    }
    return items;
  },

  async assignVisit(visitId: string, input: AssignAmcVisitInput, meta: ActorMeta) {
    const result = await amcRepository.assignAndDispatchVisit(visitId, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.visit_assign',
      entityType: 'amc_visit',
      entityId: visitId,
      afterData: { ...input, ...result },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.technicianEmployeeId) {
      void dispatchDomainEvent({
        module: 'amc',
        eventType: 'amc.visit_assigned',
        priority: 'normal',
        title: `AMC Visit Assigned (${result.updatedVisitsCount} visit${result.updatedVisitsCount === 1 ? '' : 's'})`,
        message: `You have been assigned to preventive maintenance AMC visit(s)${input.scheduledDate ? ` scheduled on ${input.scheduledDate}` : ''}.`,
        actionPath: '/amc/visits',
        relatedEntityType: 'amc_visit',
        relatedEntityId: visitId,
        requiredPermission: 'amc.read',
        recipients: { assignedEmployeeIds: [input.technicianEmployeeId] },
        createdByUserId: meta.actorUserId,
      }).catch(() => {});
    }
    return result;
  },

  async updateVisit(visitId: string, input: UpdateAmcVisitInput, meta: ActorMeta) {
    const scope = meta.auth ? await resolveAmcAccessScope(meta.auth) : undefined;
    const existingRow = await amcRepository.findVisitById(visitId);
    if (!existingRow) throw new NotFoundError('AMC visit not found');

    if (scope && !scope.isFullAmcAccess) {
      const allowed = canAccessAmcVisit(scope, {
        amcContractId: existingRow.visit.amcContractId,
        assignedEmployeeId: existingRow.visit.assignedEmployeeId,
        contractTechnicianId: existingRow.contract.technicianEmployeeId,
        backupTechnicianId: existingRow.contract.backupTechnicianEmployeeId,
        salesOwnerId: existingRow.contract.salesOwnerId,
        createdBy: existingRow.contract.createdBy,
      });
      if (!allowed) throw new ForbiddenError('You are not assigned to this AMC visit');
    }

    if (input.status === 'verified' && meta.auth && !meta.auth.permissions.includes('amc.approve')) {
      throw new ForbiddenError('Manager verification requires amc.approve permission');
    }

    const updated = await amcRepository.updateVisit(visitId, input, meta.actorUserId);
    if (!updated) throw new NotFoundError('AMC visit not found');
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.visit_update',
      entityType: 'amc_visit',
      entityId: visitId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    if (input.status === 'missed' || input.status === 'completed' || input.status === 'verified') {
      void dispatchDomainEvent({
        module: 'amc',
        eventType: `amc.visit_${input.status}`,
        priority: input.status === 'missed' ? 'high' : 'normal',
        title: `AMC Visit ${input.status.toUpperCase()}: ${existingRow.visit.visitNumber ?? existingRow.contract.contractNumber}`,
        message: `Preventive visit status updated to ${input.status} for contract ${existingRow.contract.contractNumber}.`,
        actionPath: '/amc/visits',
        relatedEntityType: 'amc_visit',
        relatedEntityId: visitId,
        requiredPermission: 'amc.read',
        recipients: { roleCodes: ['service_manager', 'service_coordinator'] },
        createdByUserId: meta.actorUserId,
      }).catch(() => {});
    }
    return updated;
  },

  // -------- Packages --------
  async listPackages(activeOnly = false) {
    await ensureAmcDefaults();
    return amcOpsRepository.listPackages(activeOnly);
  },

  async createPackage(input: CreateAmcPackageInput, meta: ActorMeta) {
    const created = await amcOpsRepository.createPackage(input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.package_create',
      entityType: 'amc_package',
      entityId: created.id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async updatePackage(id: string, input: UpdateAmcPackageInput, meta: ActorMeta) {
    const updated = await amcOpsRepository.updatePackage(id, input, meta.actorUserId);
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.package_update',
      entityType: 'amc_package',
      entityId: id,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return updated;
  },

  // -------- Renewals Pipeline --------
  async listRenewalsQueue(daysWindow: number, auth?: AuthContext) {
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    return amcOpsRepository.listRenewalsQueue(daysWindow, scope);
  },

  async upsertRenewalFollowup(contractId: string, input: AmcRenewalFollowupInput, meta: ActorMeta) {
    const saved = await amcOpsRepository.upsertRenewalFollowup(
      contractId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.renewal_followup',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },

  // -------- Billing Milestones --------
  async listBillingMilestones(query: ListAmcBillingMilestonesQuery) {
    const { items, totalItems } = await amcOpsRepository.listBillingMilestones(query);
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

  async createBillingMilestone(
    contractId: string,
    input: CreateAmcBillingMilestoneInput,
    meta: ActorMeta,
  ) {
    const created = await amcOpsRepository.createBillingMilestone(
      contractId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.billing_milestone_create',
      entityType: 'amc_contract',
      entityId: contractId,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return created;
  },

  async generateMilestoneInvoice(
    milestoneId: string,
    input: GenerateAmcBillingMilestoneInvoiceInput,
    meta: ActorMeta,
  ) {
    const res = await amcOpsRepository.generateInvoiceFromMilestone(
      milestoneId,
      input,
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.billing_invoice_generate',
      entityType: 'amc_billing_schedule',
      entityId: milestoneId,
      afterData: { invoiceId: res.invoice.id, documentNumber: res.invoice.documentNumber },
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return res;
  },

  // -------- Coverage, Dashboard, Calendar, Reports, Settings --------
  async checkCoverage(query: CheckAmcCoverageQuery) {
    return amcOpsRepository.checkComplaintCoverage(query);
  },

  async getDashboard(auth?: AuthContext) {
    await ensureAmcDefaults(auth?.user.id);
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    return amcAnalyticsRepository.getDashboardSummary(scope);
  },

  async getCalendar(query: AmcCalendarQuery, auth?: AuthContext) {
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    return amcAnalyticsRepository.getCalendarVisits(query, scope);
  },

  async runReport(query: AmcReportQuery, auth?: AuthContext) {
    const scope = auth ? await resolveAmcAccessScope(auth) : undefined;
    return amcAnalyticsRepository.runReport(query, scope);
  },

  async getSettings() {
    return getAmcSettings();
  },

  async updateSettings(input: AmcSettingsInput, meta: ActorMeta) {
    const saved = await saveAmcSettings(
      { ...input, defaultTermsAndConditions: input.defaultTermsAndConditions ?? '' },
      meta.actorUserId,
    );
    await recordAuditEvent({
      actorUserId: meta.actorUserId,
      action: 'amc.settings_update',
      entityType: 'system_setting',
      entityId: null,
      afterData: input,
      ipAddress: meta.ipAddress,
      requestId: meta.requestId,
    });
    return saved;
  },
};
