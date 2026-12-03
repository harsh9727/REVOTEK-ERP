export const AMC_PLAN_TYPES = [
  'comprehensive',
  'non_comprehensive',
  'semi_comprehensive',
] as const;
export type AmcPlanType = (typeof AMC_PLAN_TYPES)[number];

export const AMC_CONTRACT_TYPES = ['new', 'renewal', 'upgrade', 'takeover'] as const;
export type AmcContractType = (typeof AMC_CONTRACT_TYPES)[number];

export const AMC_BILLING_FREQUENCIES = [
  'monthly',
  'quarterly',
  'half_yearly',
  'annual',
  'one_time',
  'custom',
] as const;
export type AmcBillingFrequency = (typeof AMC_BILLING_FREQUENCIES)[number];

export const AMC_VISIT_FREQUENCIES = [
  'weekly',
  'fortnightly',
  'monthly',
  'bi_monthly',
  'quarterly',
  'half_yearly',
  'yearly',
  'custom',
] as const;
export type AmcVisitFrequency = (typeof AMC_VISIT_FREQUENCIES)[number];

export const AMC_STATUSES = [
  'draft',
  'pending_approval',
  'active',
  'on_hold',
  'expired',
  'renewed',
  'terminated',
  'cancelled',
] as const;
export type AmcStatus = (typeof AMC_STATUSES)[number];

export const ALLOWED_AMC_STATUS_TRANSITIONS: Record<AmcStatus, readonly AmcStatus[]> = {
  draft: ['pending_approval', 'active', 'cancelled'],
  pending_approval: ['active', 'draft', 'cancelled'],
  active: ['on_hold', 'expired', 'renewed', 'terminated', 'cancelled'],
  on_hold: ['active', 'terminated', 'cancelled'],
  expired: ['renewed', 'cancelled'],
  renewed: [],
  terminated: [],
  cancelled: [],
};

export const AMC_VISIT_TYPES = [
  'preventive_maintenance',
  'breakdown',
  'emergency',
  'inspection',
  'safety_audit',
  'callback',
] as const;
export type AmcVisitType = (typeof AMC_VISIT_TYPES)[number];

export const AMC_VISIT_STATUSES = [
  'scheduled',
  'assigned',
  'in_progress',
  'completed',
  'verified',
  'missed',
  'rescheduled',
  'cancelled',
] as const;
export type AmcVisitStatus = (typeof AMC_VISIT_STATUSES)[number];

export const AMC_DISCOUNT_TYPES = ['none', 'percent', 'fixed'] as const;
export type AmcDiscountType = (typeof AMC_DISCOUNT_TYPES)[number];

export const AMC_COVERAGE_OUTCOMES = [
  'covered_comprehensive',
  'covered_semi_comprehensive',
  'labour_only_non_comprehensive',
  'out_of_scope',
  'expired_or_inactive',
  'no_contract',
] as const;
export type AmcCoverageOutcome = (typeof AMC_COVERAGE_OUTCOMES)[number];

export const AMC_RENEWAL_FOLLOWUP_STATUSES = [
  'open',
  'proposal_sent',
  'negotiating',
  'won',
  'lost',
  'deferred',
] as const;
export type AmcRenewalFollowupStatus = (typeof AMC_RENEWAL_FOLLOWUP_STATUSES)[number];

export const AMC_BILLING_MILESTONE_STATUSES = [
  'pending',
  'invoiced',
  'partially_paid',
  'paid',
  'waived',
  'cancelled',
] as const;
export type AmcBillingMilestoneStatus = (typeof AMC_BILLING_MILESTONE_STATUSES)[number];

export const AMC_SERVICE_SCHEDULE_MODES = ['per_elevator', 'grouped_site'] as const;
export type AmcServiceScheduleMode = (typeof AMC_SERVICE_SCHEDULE_MODES)[number];

export const AMC_REPORT_TYPES = [
  'active_contracts',
  'expiring_30',
  'expiring_60',
  'expiring_90',
  'expired_contracts',
  'renewed_contracts',
  'lost_contracts',
  'revenue_summary',
  'gst_summary',
  'billing_vs_collected',
  'overdue_payments',
  'contract_profitability',
  'pm_completion_rate',
  'missed_visits',
  'overdue_visits',
  'technician_workload',
  'technician_compliance',
  'elevator_service_history',
  'breakdown_frequency',
  'parts_consumption',
] as const;
export type AmcReportType = (typeof AMC_REPORT_TYPES)[number];
