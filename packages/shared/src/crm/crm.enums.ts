export const LEAD_REQUIREMENT_TYPES = [
  'new_installation',
  'amc',
  'modernization',
  'repair',
  'other',
  'repair_maintenance',
  'replacement',
  'emergency_breakdown',
  'inspection',
  'spare_parts',
  'maintenance_contract',
] as const;
export type LeadRequirementType = (typeof LEAD_REQUIREMENT_TYPES)[number];

export const LEAD_STAGES = [
  'new',
  'contacted',
  'interested',
  'qualified',
  'site_visit_required',
  'site_visit_scheduled',
  'site_visit',
  'quotation_pending',
  'proposal_sent',
  'quotation_sent',
  'negotiation',
  'won',
  'lost',
  'not_interested',
  'on_hold',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const CRM_CUSTOMER_TYPES = [
  'individual',
  'residential_society',
  'builder_developer',
  'commercial_building',
  'hospital',
  'hotel',
  'office',
  'shopping_mall',
  'industrial_building',
  'government_organization',
  'other',
] as const;
export type CrmCustomerType = (typeof CRM_CUSTOMER_TYPES)[number];

export const CRM_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type CrmPriority = (typeof CRM_PRIORITIES)[number];

export const ENQUIRY_CATEGORIES = [
  'new_installation',
  'elevator_amc',
  'elevator_repair',
  'elevator_modernization',
  'elevator_replacement',
  'emergency_breakdown',
  'maintenance_contract',
  'other',
] as const;
export type EnquiryCategory = (typeof ENQUIRY_CATEGORIES)[number];

export const ENQUIRY_STAGES = [
  'new',
  'assigned',
  'contacted',
  'requirement_understood',
  'site_visit_required',
  'site_inspection',
  'quotation_preparation',
  'quotation_sent',
  'negotiation',
  'converted',
  'lost',
] as const;
export type EnquiryStage = (typeof ENQUIRY_STAGES)[number];

export const PIPELINE_STAGES = [
  'new_lead',
  'contacted',
  'qualified',
  'site_visit',
  'requirement_confirmed',
  'quotation_preparation',
  'quotation_sent',
  'negotiation',
  'won',
  'lost',
] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const PIPELINE_STAGE_PROBABILITY: Record<PipelineStage, number> = {
  new_lead: 10,
  contacted: 20,
  qualified: 35,
  site_visit: 45,
  requirement_confirmed: 60,
  quotation_preparation: 70,
  quotation_sent: 80,
  negotiation: 90,
  won: 100,
  lost: 0,
};

export const FOLLOW_UP_TYPES = [
  'call',
  'email',
  'site_visit',
  'meeting',
  'whatsapp',
  'first_contact',
  'quotation_followup',
  'payment_followup',
  'amc_renewal_followup',
  'general',
] as const;
export type FollowUpType = (typeof FOLLOW_UP_TYPES)[number];

export const FOLLOW_UP_STATUSES = [
  'scheduled',
  'pending',
  'completed',
  'rescheduled',
  'cancelled',
  'missed',
] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number];

export const SITE_VISIT_PURPOSES = [
  'initial_visit',
  'technical_inspection',
  'elevator_survey',
  'amc_inspection',
  'quotation_discussion',
  'negotiation_meeting',
  'followup_visit',
] as const;
export type SiteVisitPurpose = (typeof SITE_VISIT_PURPOSES)[number];

export const SITE_VISIT_STATUSES = [
  'scheduled',
  'completed',
  'rescheduled',
  'cancelled',
] as const;
export type SiteVisitStatus = (typeof SITE_VISIT_STATUSES)[number];

export const COMMUNICATION_TYPES = [
  'phone_call',
  'whatsapp',
  'email',
  'meeting',
  'site_visit',
  'internal_note',
  'other',
] as const;
export type CommunicationType = (typeof COMMUNICATION_TYPES)[number];

export const AMC_OPPORTUNITY_STATUSES = [
  'upcoming_expiry',
  'renewal_reminder',
  'customer_contacted',
  'requirement_confirmed',
  'amc_quotation',
  'negotiation',
  'renewed',
  'lost',
] as const;
export type AmcOpportunityStatus = (typeof AMC_OPPORTUNITY_STATUSES)[number];

export const LOST_REASON_CATEGORIES = [
  'price_too_high',
  'competitor_selected',
  'customer_not_interested',
  'budget_not_available',
  'project_cancelled',
  'no_response',
  'requirement_postponed',
  'existing_vendor_continued',
  'other',
] as const;
export type LostReasonCategory = (typeof LOST_REASON_CATEGORIES)[number];

export const CRM_DASHBOARD_PRESETS = ['today', 'week', 'month', 'quarter', 'year', 'custom'] as const;
export type CrmDashboardPreset = (typeof CRM_DASHBOARD_PRESETS)[number];
