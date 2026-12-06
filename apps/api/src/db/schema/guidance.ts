import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type {
  GuidanceAffectedModuleDetail,
  GuidanceContentBlock,
  GuidanceSourceReference,
  GuidanceWorkflowStepMeta,
} from '@revotek/shared';
import { actorColumns, auditTimestamps, softDeleteTimestamp } from './base.js';
import { users } from './identity.js';
import { mediaAssets } from './media.js';

export const guidancePublicationStatusEnum = pgEnum('guidance_publication_status', [
  'draft',
  'in_review',
  'approved',
  'published',
  'archived',
]);

export const guidanceArticleTypeEnum = pgEnum('guidance_article_type', [
  'module_guide',
  'tutorial',
  'troubleshooting',
  'quick_start',
  'best_practice',
  'policy_note',
]);

export const guidanceVerificationStatusEnum = pgEnum('guidance_verification_status', [
  'verified_implemented',
  'partially_implemented',
  'planned',
  'requires_confirmation',
]);

export const guidanceImpactLevelEnum = pgEnum('guidance_impact_level', [
  'direct',
  'indirect',
  'potential',
  'none',
]);

export const guidanceModules = pgTable(
  'guidance_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    name: varchar('name', { length: 150 }).notNull(),
    summary: text('summary').notNull(),
    whyDeveloped: text('why_developed').notNull(),
    problemSolved: text('problem_solved').notNull(),
    objectivesJson: jsonb('objectives_json').$type<string[]>().default([]).notNull(),
    targetRolesJson: jsonb('target_roles_json').$type<string[]>().default([]).notNull(),
    businessOwnerRole: varchar('business_owner_role', { length: 100 }),
    frontendBasePath: varchar('frontend_base_path', { length: 150 }),
    backendApiPrefix: varchar('backend_api_prefix', { length: 150 }),
    primaryTablesJson: jsonb('primary_tables_json').$type<string[]>().default([]).notNull(),
    implementationStatus: guidanceVerificationStatusEnum('implementation_status')
      .default('verified_implemented')
      .notNull(),
    requiredPermissionCode: varchar('required_permission_code', { length: 120 }),
    displayOrder: integer('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_modules_order_active').on(table.displayOrder, table.isActive)],
);

export const guidanceCategories = pgTable(
  'guidance_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 80 }).notNull().unique(),
    name: varchar('name', { length: 120 }).notNull(),
    description: text('description'),
    iconName: varchar('icon_name', { length: 60 }),
    displayOrder: integer('display_order').default(0).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_categories_active').on(table.isActive, table.displayOrder)],
);

export const guidanceArticles = pgTable(
  'guidance_articles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: varchar('slug', { length: 120 }).notNull().unique(),
    title: varchar('title', { length: 220 }).notNull(),
    summary: text('summary').notNull(),
    articleType: guidanceArticleTypeEnum('article_type').notNull(),
    moduleId: uuid('module_id').references(() => guidanceModules.id, { onDelete: 'set null' }),
    categoryId: uuid('category_id').references(() => guidanceCategories.id, { onDelete: 'set null' }),
    status: guidancePublicationStatusEnum('status').default('draft').notNull(),
    verificationStatus: guidanceVerificationStatusEnum('verification_status')
      .default('verified_implemented')
      .notNull(),
    contentBlocksJson: jsonb('content_blocks_json')
      .$type<GuidanceContentBlock[]>()
      .default([])
      .notNull(),
    searchTagsJson: jsonb('search_tags_json').$type<string[]>().default([]).notNull(),
    visibleRoleCodesJson: jsonb('visible_role_codes_json').$type<string[]>().default([]).notNull(),
    requiredPermissionCode: varchar('required_permission_code', { length: 120 }),
    relatedArticleSlugsJson: jsonb('related_article_slugs_json')
      .$type<string[]>()
      .default([])
      .notNull(),
    sourceReferencesJson: jsonb('source_references_json')
      .$type<GuidanceSourceReference[]>()
      .default([])
      .notNull(),
    estimatedReadMinutes: integer('estimated_read_minutes').default(4).notNull(),
    isQuickStart: boolean('is_quick_start').default(false).notNull(),
    isPopular: boolean('is_popular').default(false).notNull(),
    isSystemGuide: boolean('is_system_guide').default(false).notNull(),
    currentVersion: integer('current_version').default(1).notNull(),
    viewCount: integer('view_count').default(0).notNull(),
    helpfulCount: integer('helpful_count').default(0).notNull(),
    notHelpfulCount: integer('not_helpful_count').default(0).notNull(),
    authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    reviewerUserId: uuid('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
    publishedByUserId: uuid('published_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    coverMediaAssetId: uuid('cover_media_asset_id').references(() => mediaAssets.id, {
      onDelete: 'set null',
    }),
    ...actorColumns,
    ...auditTimestamps,
    ...softDeleteTimestamp,
  },
  (table) => [
    index('idx_guidance_articles_status_type').on(table.status, table.articleType),
    index('idx_guidance_articles_module').on(table.moduleId),
    index('idx_guidance_articles_category').on(table.categoryId),
    index('idx_guidance_articles_updated').on(table.updatedAt),
    index('idx_guidance_articles_deleted').on(table.deletedAt),
  ],
);

export const guidanceArticleVersions = pgTable(
  'guidance_article_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    articleId: uuid('article_id')
      .notNull()
      .references(() => guidanceArticles.id, { onDelete: 'cascade' }),
    versionNumber: integer('version_number').notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    summary: text('summary').notNull(),
    contentBlocksJson: jsonb('content_blocks_json')
      .$type<GuidanceContentBlock[]>()
      .default([])
      .notNull(),
    statusAtSnapshot: guidancePublicationStatusEnum('status_at_snapshot').notNull(),
    changeNote: varchar('change_note', { length: 400 }),
    authorUserId: uuid('author_user_id').references(() => users.id, { onDelete: 'set null' }),
    reviewerUserId: uuid('reviewer_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_guidance_article_version').on(table.articleId, table.versionNumber),
    index('idx_guidance_versions_article').on(table.articleId),
  ],
);

export const guidanceFields = pgTable(
  'guidance_fields',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    pageName: varchar('page_name', { length: 150 }).notNull(),
    formName: varchar('form_name', { length: 150 }).notNull(),
    fieldName: varchar('field_name', { length: 120 }).notNull(),
    displayLabel: varchar('display_label', { length: 150 }).notNull(),
    fieldType: varchar('field_type', { length: 50 }).notNull(),
    isRequired: boolean('is_required').default(false).notNull(),
    isAutoGenerated: boolean('is_auto_generated').default(false).notNull(),
    isEditable: boolean('is_editable').default(true).notNull(),
    editableRolesJson: jsonb('editable_roles_json').$type<string[]>().default([]).notNull(),
    purpose: text('purpose').notNull(),
    whyExists: text('why_exists').notNull(),
    howToEnter: text('how_to_enter').notNull(),
    validFormat: varchar('valid_format', { length: 250 }),
    exampleValue: varchar('example_value', { length: 250 }),
    defaultValue: varchar('default_value', { length: 150 }),
    validationRulesText: text('validation_rules_text'),
    dbColumnName: varchar('db_column_name', { length: 120 }),
    dbTableName: varchar('db_table_name', { length: 120 }),
    dataSourceDescription: varchar('data_source_description', { length: 250 }),
    fieldDependenciesText: text('field_dependencies_text'),
    crossModuleImpactText: text('cross_module_impact_text'),
    commonMistakesText: text('common_mistakes_text'),
    relatedFieldIdsJson: jsonb('related_field_ids_json').$type<string[]>().default([]).notNull(),
    verificationStatus: guidanceVerificationStatusEnum('verification_status')
      .default('verified_implemented')
      .notNull(),
    sourceRef: varchar('source_ref', { length: 250 }),
    status: guidancePublicationStatusEnum('status').default('published').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    uniqueIndex('uq_guidance_field_form_key').on(table.moduleId, table.formName, table.fieldName),
    index('idx_guidance_fields_module').on(table.moduleId),
    index('idx_guidance_fields_table').on(table.dbTableName),
    index('idx_guidance_fields_required').on(table.isRequired),
  ],
);

export const guidanceFeatures = pgTable(
  'guidance_features',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    featureCode: varchar('feature_code', { length: 100 }).notNull().unique(),
    name: varchar('name', { length: 180 }).notNull(),
    purpose: text('purpose').notNull(),
    businessUseCase: text('business_use_case').notNull(),
    howToUseStepsJson: jsonb('how_to_use_steps_json').$type<string[]>().default([]).notNull(),
    requiredPermissionsJson: jsonb('required_permissions_json')
      .$type<string[]>()
      .default([])
      .notNull(),
    inputParametersText: text('input_parameters_text'),
    outputResultText: text('output_result_text'),
    apiEndpoint: varchar('api_endpoint', { length: 180 }),
    serviceFunction: varchar('service_function', { length: 180 }),
    frontendComponent: varchar('frontend_component', { length: 180 }),
    dbOperationsText: text('db_operations_text'),
    validationRulesText: text('validation_rules_text'),
    errorScenariosText: text('error_scenarios_text'),
    crossModuleEffectsText: text('cross_module_effects_text'),
    implementationStatus: guidanceVerificationStatusEnum('implementation_status')
      .default('verified_implemented')
      .notNull(),
    sourceRef: varchar('source_ref', { length: 250 }),
    status: guidancePublicationStatusEnum('status').default('published').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_guidance_features_module').on(table.moduleId),
    index('idx_guidance_features_status').on(table.implementationStatus),
  ],
);

export const guidanceWorkflows = pgTable(
  'guidance_workflows',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    workflowCode: varchar('workflow_code', { length: 100 }).notNull().unique(),
    name: varchar('name', { length: 180 }).notNull(),
    summary: text('summary').notNull(),
    triggerEvent: varchar('trigger_event', { length: 200 }).notNull(),
    stepsJson: jsonb('steps_json').$type<GuidanceWorkflowStepMeta[]>().default([]).notNull(),
    businessRulesJson: jsonb('business_rules_json').$type<string[]>().default([]).notNull(),
    commonMistakesJson: jsonb('common_mistakes_json').$type<string[]>().default([]).notNull(),
    implementationStatus: guidanceVerificationStatusEnum('implementation_status')
      .default('verified_implemented')
      .notNull(),
    sourceRef: varchar('source_ref', { length: 250 }),
    status: guidancePublicationStatusEnum('status').default('published').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_workflows_module').on(table.moduleId)],
);

export const guidanceModuleRelationships = pgTable(
  'guidance_module_relationships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceModuleId: uuid('source_module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    targetModuleId: uuid('target_module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    relationshipLabel: varchar('relationship_label', { length: 150 }).notNull(),
    purpose: text('purpose').notNull(),
    dataTransferred: text('data_transferred').notNull(),
    dbRelationshipRef: varchar('db_relationship_ref', { length: 250 }),
    apiOrServiceRef: varchar('api_or_service_ref', { length: 250 }),
    triggerAction: varchar('trigger_action', { length: 150 }),
    direction: varchar('direction', { length: 30 }).default('outgoing').notNull(),
    isMandatory: boolean('is_mandatory').default(false).notNull(),
    verificationStatus: guidanceVerificationStatusEnum('verification_status')
      .default('verified_implemented')
      .notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_guidance_rel_source').on(table.sourceModuleId),
    index('idx_guidance_rel_target').on(table.targetModuleId),
  ],
);

export const guidanceImpactRules = pgTable(
  'guidance_impact_rules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id')
      .notNull()
      .references(() => guidanceModules.id, { onDelete: 'cascade' }),
    operationType: varchar('operation_type', { length: 40 }).notNull(),
    operationTitle: varchar('operation_title', { length: 180 }).notNull(),
    currentModuleChanges: text('current_module_changes').notNull(),
    affectedDbTablesJson: jsonb('affected_db_tables_json').$type<string[]>().default([]).notNull(),
    affectedModulesJson: jsonb('affected_modules_json')
      .$type<GuidanceAffectedModuleDetail[]>()
      .default([])
      .notNull(),
    triggeredNotificationsText: text('triggered_notifications_text'),
    affectedReportsMetricsText: text('affected_reports_metrics_text'),
    requiredPermissionsJson: jsonb('required_permissions_json')
      .$type<string[]>()
      .default([])
      .notNull(),
    historicalRecordBehavior: text('historical_record_behavior').notNull(),
    restrictionsText: text('restrictions_text'),
    isReversible: boolean('is_reversible').default(false).notNull(),
    reversalInstructions: text('reversal_instructions'),
    failureHandlingText: text('failure_handling_text'),
    overallImpactLevel: guidanceImpactLevelEnum('overall_impact_level').default('direct').notNull(),
    sourceRef: varchar('source_ref', { length: 250 }),
    verificationStatus: guidanceVerificationStatusEnum('verification_status')
      .default('verified_implemented')
      .notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_impact_mod_op').on(table.moduleId, table.operationType)],
);

export const guidanceFaqs = pgTable(
  'guidance_faqs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    moduleId: uuid('module_id').references(() => guidanceModules.id, { onDelete: 'set null' }),
    entryKind: varchar('entry_kind', { length: 30 }).default('faq').notNull(),
    category: varchar('category', { length: 80 }).notNull(),
    questionOrProblem: varchar('question_or_problem', { length: 300 }).notNull(),
    answerOrResolution: text('answer_or_resolution').notNull(),
    possibleReason: text('possible_reason'),
    resolutionStepsJson: jsonb('resolution_steps_json').$type<string[]>().default([]).notNull(),
    requiredPermissionCode: varchar('required_permission_code', { length: 120 }),
    escalationRole: varchar('escalation_role', { length: 100 }),
    relatedFeatureName: varchar('related_feature_name', { length: 150 }),
    searchKeywords: varchar('search_keywords', { length: 400 }),
    helpfulCount: integer('helpful_count').default(0).notNull(),
    notHelpfulCount: integer('not_helpful_count').default(0).notNull(),
    status: guidancePublicationStatusEnum('status').default('published').notNull(),
    visibleRoleCodesJson: jsonb('visible_role_codes_json').$type<string[]>().default([]).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [
    index('idx_guidance_faqs_module_kind').on(table.moduleId, table.entryKind, table.status),
  ],
);

export const guidanceGlossary = pgTable(
  'guidance_glossary',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    term: varchar('term', { length: 150 }).notNull().unique(),
    gujaratiTerm: varchar('gujarati_term', { length: 180 }),
    shortDefinition: text('short_definition').notNull(),
    gujaratiExplanation: text('gujarati_explanation'),
    businessMeaning: text('business_meaning').notNull(),
    moduleId: uuid('module_id').references(() => guidanceModules.id, { onDelete: 'set null' }),
    exampleUsage: text('example_usage'),
    relatedTermsJson: jsonb('related_terms_json').$type<string[]>().default([]).notNull(),
    status: guidancePublicationStatusEnum('status').default('published').notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_glossary_module').on(table.moduleId)],
);

export const guidanceFavorites = pgTable(
  'guidance_favorites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    articleId: uuid('article_id')
      .notNull()
      .references(() => guidanceArticles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_guidance_favorite_user_article').on(table.userId, table.articleId),
    index('idx_guidance_favorites_user').on(table.userId),
  ],
);

export const guidanceFeedback = pgTable(
  'guidance_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    targetType: varchar('target_type', { length: 30 }).notNull(),
    targetId: uuid('target_id').notNull(),
    isHelpful: boolean('is_helpful').notNull(),
    comment: varchar('comment', { length: 500 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_guidance_feedback_target').on(table.targetType, table.targetId)],
);

export const guidanceViews = pgTable(
  'guidance_views',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    articleId: uuid('article_id')
      .notNull()
      .references(() => guidanceArticles.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    viewedAt: timestamp('viewed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_guidance_views_article_date').on(table.articleId, table.viewedAt)],
);

export const guidanceAnnouncements = pgTable(
  'guidance_announcements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: varchar('title', { length: 180 }).notNull(),
    message: text('message').notNull(),
    severity: varchar('severity', { length: 20 }).default('info').notNull(),
    targetRoleCodesJson: jsonb('target_role_codes_json').$type<string[]>().default([]).notNull(),
    relatedArticleId: uuid('related_article_id').references(() => guidanceArticles.id, {
      onDelete: 'set null',
    }),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    isActive: boolean('is_active').default(true).notNull(),
    ...actorColumns,
    ...auditTimestamps,
  },
  (table) => [index('idx_guidance_announcements_active').on(table.isActive, table.startsAt)],
);
