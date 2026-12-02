import type {
  AmcOpportunityStatus,
  CrmPriority,
  EnquiryStage,
  LeadStage,
  PipelineStage,
} from '@revotek/shared';

export type BadgeTone = 'secondary' | 'outline' | 'warning' | 'success' | 'destructive';

export const STAGE_BADGE: Record<LeadStage, BadgeTone> = {
  new: 'outline',
  contacted: 'secondary',
  interested: 'secondary',
  qualified: 'warning',
  site_visit_required: 'warning',
  site_visit_scheduled: 'warning',
  site_visit: 'warning',
  quotation_pending: 'warning',
  proposal_sent: 'warning',
  quotation_sent: 'warning',
  negotiation: 'warning',
  won: 'success',
  lost: 'destructive',
  not_interested: 'destructive',
  on_hold: 'secondary',
};

export const PIPELINE_STAGE_BADGE: Record<PipelineStage, BadgeTone> = {
  new_lead: 'outline',
  contacted: 'secondary',
  qualified: 'warning',
  site_visit: 'warning',
  requirement_confirmed: 'warning',
  quotation_preparation: 'warning',
  quotation_sent: 'warning',
  negotiation: 'warning',
  won: 'success',
  lost: 'destructive',
};

export const ENQUIRY_STAGE_BADGE: Record<EnquiryStage, BadgeTone> = {
  new: 'outline',
  assigned: 'secondary',
  contacted: 'secondary',
  requirement_understood: 'warning',
  site_visit_required: 'warning',
  site_inspection: 'warning',
  quotation_preparation: 'warning',
  quotation_sent: 'warning',
  negotiation: 'warning',
  converted: 'success',
  lost: 'destructive',
};

export const AMC_OPP_BADGE: Record<AmcOpportunityStatus, BadgeTone> = {
  upcoming_expiry: 'warning',
  renewal_reminder: 'warning',
  customer_contacted: 'secondary',
  requirement_confirmed: 'secondary',
  amc_quotation: 'warning',
  negotiation: 'warning',
  renewed: 'success',
  lost: 'destructive',
};

export const PRIORITY_BADGE: Record<CrmPriority, BadgeTone> = {
  low: 'outline',
  normal: 'secondary',
  high: 'warning',
  urgent: 'destructive',
};

export const INR_FORMATTER = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatLabel(value: string): string {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
