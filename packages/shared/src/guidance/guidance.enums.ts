export const GUIDANCE_PUBLICATION_STATUSES = [
  'draft',
  'in_review',
  'approved',
  'published',
  'archived',
] as const;
export type GuidancePublicationStatus = (typeof GUIDANCE_PUBLICATION_STATUSES)[number];

export const GUIDANCE_ARTICLE_TYPES = [
  'module_guide',
  'tutorial',
  'troubleshooting',
  'quick_start',
  'best_practice',
  'policy_note',
] as const;
export type GuidanceArticleType = (typeof GUIDANCE_ARTICLE_TYPES)[number];

export const GUIDANCE_VERIFICATION_STATUSES = [
  'verified_implemented',
  'partially_implemented',
  'planned',
  'requires_confirmation',
] as const;
export type GuidanceVerificationStatus = (typeof GUIDANCE_VERIFICATION_STATUSES)[number];

export const GUIDANCE_IMPACT_LEVELS = [
  'direct',
  'indirect',
  'potential',
  'none',
] as const;
export type GuidanceImpactLevel = (typeof GUIDANCE_IMPACT_LEVELS)[number];

export const GUIDANCE_FIELD_TYPES = [
  'text',
  'number',
  'currency',
  'date',
  'select',
  'multi_select',
  'boolean',
  'uuid_lookup',
  'file',
  'textarea',
  'json',
] as const;
export type GuidanceFieldType = (typeof GUIDANCE_FIELD_TYPES)[number];

export const GUIDANCE_OPERATION_TYPES = [
  'create',
  'edit',
  'status_change',
  'approve',
  'reject',
  'cancel',
  'archive',
  'delete',
  'restore',
  'renew',
  'assign',
  'reassign',
  'export',
] as const;
export type GuidanceOperationType = (typeof GUIDANCE_OPERATION_TYPES)[number];

export const GUIDANCE_FAQ_KINDS = ['faq', 'troubleshooting'] as const;
export type GuidanceFaqKind = (typeof GUIDANCE_FAQ_KINDS)[number];

export const GUIDANCE_BLOCK_TYPES = [
  'heading',
  'paragraph',
  'bullet_list',
  'numbered_list',
  'table',
  'callout',
  'code',
  'steps',
  'link',
  'media',
] as const;
export type GuidanceBlockType = (typeof GUIDANCE_BLOCK_TYPES)[number];

export const GUIDANCE_CALLOUT_VARIANTS = ['info', 'warning', 'tip', 'important'] as const;
export type GuidanceCalloutVariant = (typeof GUIDANCE_CALLOUT_VARIANTS)[number];

export const GUIDANCE_ANNOUNCEMENT_SEVERITIES = ['info', 'warning', 'important'] as const;
export type GuidanceAnnouncementSeverity = (typeof GUIDANCE_ANNOUNCEMENT_SEVERITIES)[number];

export const GUIDANCE_WORKFLOW_ACTIONS = [
  'submit_review',
  'approve',
  'publish',
  'unpublish',
  'archive',
  'restore',
] as const;
export type GuidanceWorkflowAction = (typeof GUIDANCE_WORKFLOW_ACTIONS)[number];

export const GUIDANCE_STATUS_LABELS: Record<GuidancePublicationStatus, string> = {
  draft: 'Draft',
  in_review: 'In Review',
  approved: 'Approved',
  published: 'Published',
  archived: 'Archived',
};

export const GUIDANCE_VERIFICATION_LABELS: Record<GuidanceVerificationStatus, string> = {
  verified_implemented: 'Verified Implemented',
  partially_implemented: 'Partially Implemented',
  planned: 'Planned',
  requires_confirmation: 'Requires Business Confirmation',
};

export const GUIDANCE_ARTICLE_TYPE_LABELS: Record<GuidanceArticleType, string> = {
  module_guide: 'Module Guide',
  tutorial: 'User Tutorial',
  troubleshooting: 'Troubleshooting',
  quick_start: 'Quick Start',
  best_practice: 'Best Practice',
  policy_note: 'Policy & Governance',
};

export const GUIDANCE_IMPACT_LEVEL_LABELS: Record<GuidanceImpactLevel, string> = {
  direct: 'Direct Impact',
  indirect: 'Indirect Impact',
  potential: 'Potential Impact',
  none: 'No Verified Impact',
};

export const GUIDANCE_OPERATION_LABELS: Record<GuidanceOperationType, string> = {
  create: 'Create',
  edit: 'Edit / Update',
  status_change: 'Status Change',
  approve: 'Approve',
  reject: 'Reject',
  cancel: 'Cancel',
  archive: 'Archive',
  delete: 'Delete',
  restore: 'Restore',
  renew: 'Renew',
  assign: 'Assign',
  reassign: 'Reassign',
  export: 'Export',
};
