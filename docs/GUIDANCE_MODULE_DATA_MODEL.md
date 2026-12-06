# Revotek ERP — Guidance & Knowledge Center Data Model

**Design Phase:** Phase 1 Data Architecture Specification (No Migrations Generated Yet)  
**Date:** 2026-12-06  
**ORM & DB:** Drizzle ORM (`0.45.2`) + PostgreSQL (`apps/api/src/db/schema/guidance.ts`)

---

## 1. Reuse vs. New Table Decisions

Per codebase safety rules, the Guidance Center **reuses** existing system tables where identical infrastructure already exists and introduces **new `guidance_*` tables** only for dedicated knowledge/CMS domain entities:

- **Reused Existing Tables (Zero Duplication):**
  - `users` (`identity.ts`) — author, reviewer, publisher, feedback/favorite user references.
  - `roles` & `permissions` (`identity.ts`) — RBAC role-wise visibility codes & `guidance.*` permissions.
  - `media_assets` (`media.ts`) — screenshot, PDF, and short video attachments uploaded via Cloudinary (`category: 'guidance_attachment'`), eliminating a duplicate `guidance_attachments` binary table.
  - `audit_logs` (`audit.ts`) — all Guidance CRUD/publish/archive change history via `recordAuditEvent()`, eliminating a duplicate `guidance_audit_logs` table.
  - `system_settings` (`system-settings.ts`) — stores `key = 'guidance_settings'` JSON configuration.
- **New Domain Schema (`apps/api/src/db/schema/guidance.ts`, `15` tables + `4` `pgEnum`s):**
  - `guidance_modules`, `guidance_categories`, `guidance_articles`, `guidance_article_versions`, `guidance_fields`, `guidance_features`, `guidance_workflows`, `guidance_module_relationships`, `guidance_impact_rules`, `guidance_faqs`, `guidance_glossary`, `guidance_favorites`, `guidance_feedback`, `guidance_views`, `guidance_announcements`.
  - *(Note: `guidance_sections` from the prompt's candidate list is modeled cleanly as structured validated JSONB `contentBlocks` inside `guidance_articles` & `guidance_article_versions`, keeping atomic multi-block edits and version snapshots trivial without join bloat.)*

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
  guidance_modules ||--o{ guidance_articles : organizes
  guidance_categories ||--o{ guidance_articles : classifies
  guidance_articles ||--o{ guidance_article_versions : versions
  guidance_modules ||--o{ guidance_fields : documents_fields
  guidance_modules ||--o{ guidance_features : documents_features
  guidance_modules ||--o{ guidance_workflows : documents_workflows
  guidance_modules ||--o{ guidance_module_relationships : source_module
  guidance_modules ||--o{ guidance_module_relationships : target_module
  guidance_modules ||--o{ guidance_impact_rules : analyzes_operations
  guidance_modules ||--o{ guidance_faqs : answers_questions
  guidance_modules ||--o{ guidance_glossary : defines_terms

  users ||--o{ guidance_articles : authors_reviews
  users ||--o{ guidance_favorites : bookmarks
  guidance_articles ||--o{ guidance_favorites : favorited_by
  guidance_articles ||--o{ guidance_views : viewed_by
  guidance_articles ||--o{ guidance_feedback : rated_by
  media_assets ||--o{ guidance_articles : cover_or_attachments
```

---

## 3. PostgreSQL Enums (`guidance.ts`)

1. `guidancePublicationStatusEnum` (`guidance_publication_status`): `'draft' | 'in_review' | 'approved' | 'published' | 'archived'`
2. `guidanceArticleTypeEnum` (`guidance_article_type`): `'module_guide' | 'tutorial' | 'troubleshooting' | 'quick_start' | 'best_practice' | 'policy_note'`
3. `guidanceVerificationStatusEnum` (`guidance_verification_status`): `'verified_implemented' | 'partially_implemented' | 'planned' | 'requires_confirmation'`
4. `guidanceImpactLevelEnum` (`guidance_impact_level`): `'direct' | 'indirect' | 'potential' | 'none'`

---

## 4. Detailed Table Specifications (`guidance.ts`)

All primary keys use `uuid('id').defaultRandom().primaryKey()`. Standard columns reuse `actorColumns`, `auditTimestamps`, and `softDeleteTimestamp` from [base.ts](file:///D:/Revotek-ERP/apps/api/src/db/schema/base.ts).

### 4.1 `guidance_modules`
| Column | Type / Constraints | Purpose & Indexes |
|---|---|---|
| `id` | `uuid` PK | Primary key |
| `slug` | `varchar(80)` `notNull().unique()` | URL slug (e.g. `amc`, `hr`, `tasks`, `complaint-service`) |
| `name` | `varchar(150)` `notNull()` | Display module title |
| `summary` | `text` `notNull()` | Concise 1–2 sentence executive summary |
| `whyDeveloped` | `text` `notNull()` | Business rationale behind module |
| `problemSolved` | `text` `notNull()` | Operational pain point addressed |
| `objectivesJson` | `jsonb` `$type<string[]>()` `default([])` | Main business objectives |
| `targetRolesJson` | `jsonb` `$type<string[]>()` `default([])` | Target roles (`ceo_super_admin`, `hr_manager`, etc.) |
| `businessOwnerRole` | `varchar(100)` | Business owner label (e.g. `Service Manager`) |
| `frontendBasePath` | `varchar(150)` | Verified route path in `apps/admin` (e.g. `/amc/contracts`) |
| `backendApiPrefix` | `varchar(150)` | Verified API base path (e.g. `/api/v1/amc`) |
| `primaryTablesJson` | `jsonb` `$type<string[]>()` `default([])` | Verified PostgreSQL table names |
| `implementationStatus` | `guidanceVerificationStatusEnum` `notNull()` | Verification badge (`verified_implemented`, etc.) |
| `requiredPermissionCode` | `varchar(120)` | Primary RBAC code (e.g. `amc.read`) |
| `displayOrder` | `integer` `default(0)` `notNull()` | Ordered index |
| `isActive` | `boolean` `default(true)` `notNull()` | Visibility toggle; `idx_guidance_modules_order_active(displayOrder, isActive)` |
| Audit | `actorColumns`, `auditTimestamps` | Standard tracking |

### 4.2 `guidance_categories`
- Columns: `id` (PK), `slug` (`unique`), `name`, `description`, `iconName` (`varchar(60)`), `displayOrder` (`integer`), `isActive` (`boolean`), `actorColumns`, `auditTimestamps`.
- Index: `idx_guidance_categories_active(isActive, displayOrder)`.

### 4.3 `guidance_articles`
- Columns: `id` (PK), `slug` (`unique`), `title` (`varchar(220)`), `summary` (`text`), `articleType` (`guidanceArticleTypeEnum`), `moduleId` (FK `-> guidanceModules(set null)`), `categoryId` (FK `-> guidanceCategories(set null)`), `status` (`guidancePublicationStatusEnum` default `'draft'`), `verificationStatus` (`guidanceVerificationStatusEnum`), `contentBlocksJson` (`jsonb` typed `GuidanceContentBlock[]`), `searchTagsJson` (`jsonb` `string[]`), `visibleRoleCodesJson` (`jsonb` `string[]`, empty = all permitted readers), `requiredPermissionCode` (`varchar(120)` nullable), `relatedArticleSlugsJson` (`jsonb` `string[]`), `sourceReferencesJson` (`jsonb` `{ label, filePath, symbol? }[]`), `estimatedReadMinutes` (`integer` default `4`), `isQuickStart` (`boolean` default `false`), `isPopular` (`boolean` default `false`), `isSystemGuide` (`boolean` default `false`), `currentVersion` (`integer` default `1`), `viewCount` (`integer` default `0`), `helpfulCount` (`integer` default `0`), `notHelpfulCount` (`integer` default `0`), `authorUserId` (FK `-> users(set null)`), `reviewerUserId` (FK `-> users(set null)`), `publishedByUserId` (FK `-> users(set null)`), `publishedAt` (`timestamptz`), `coverMediaAssetId` (FK `-> mediaAssets(set null)`), `actorColumns`, `auditTimestamps`, `deletedAt` (`softDeleteTimestamp`).
- Indexes: `idx_guidance_articles_status_type(status, articleType)`, `idx_guidance_articles_module(moduleId)`, `idx_guidance_articles_category(categoryId)`, `idx_guidance_articles_updated(updatedAt)`, `idx_guidance_articles_deleted(deletedAt)`.

### 4.4 `guidance_article_versions`
- Immutable snapshot history whenever an article is created, edited, approved, published, or restored.
- Columns: `id` (PK), `articleId` (FK `-> guidanceArticles(cascade)`), `versionNumber` (`integer`), `title`, `summary`, `contentBlocksJson` (`jsonb`), `statusAtSnapshot` (`guidancePublicationStatusEnum`), `changeNote` (`varchar(400)`), `authorUserId` (FK `-> users(set null)`), `reviewerUserId` (FK `-> users(set null)`), `createdAt` (`timestamptz`).
- Constraints/Indexes: Unique `uq_guidance_article_version(articleId, versionNumber)`, `idx_guidance_versions_article(articleId)`.

### 4.5 `guidance_fields` (Centralized Field Dictionary)
- Columns: `id` (PK), `moduleId` (FK `-> guidanceModules(cascade)`), `pageName` (`varchar(150)`), `formName` (`varchar(150)`), `fieldName` (`varchar(120)` — e.g. `contractValue`), `displayLabel` (`varchar(150)` — e.g. `Contract Value`), `fieldType` (`varchar(50)` — `text | number | currency | date | select | multi_select | boolean | uuid_lookup | file | textarea | json`), `isRequired` (`boolean`), `isAutoGenerated` (`boolean` default `false`), `isEditable` (`boolean` default `true`), `editableRolesJson` (`jsonb` `string[]`), `purpose` (`text`), `whyExists` (`text`), `howToEnter` (`text`), `validFormat` (`varchar(250)`), `exampleValue` (`varchar(250)`), `defaultValue` (`varchar(150)`), `validationRulesText` (`text`), `dbColumnName` (`varchar(120)`), `dbTableName` (`varchar(120)`), `dataSourceDescription` (`varchar(250)`), `fieldDependenciesText` (`text`), `crossModuleImpactText` (`text`), `commonMistakesText` (`text`), `relatedFieldIdsJson` (`jsonb` `string[]`), `verificationStatus` (`guidanceVerificationStatusEnum`), `sourceRef` (`varchar(250)`), `status` (`guidancePublicationStatusEnum` default `'published'`), `actorColumns`, `auditTimestamps`.
- Constraints/Indexes: Unique `uq_guidance_field_form_key(moduleId, formName, fieldName)`, `idx_guidance_fields_module(moduleId)`, `idx_guidance_fields_table(dbTableName)`, `idx_guidance_fields_required(isRequired)`.

### 4.6 `guidance_features` (Feature & Function Catalog)
- Columns: `id` (PK), `moduleId` (FK `-> guidanceModules(cascade)`), `featureCode` (`varchar(100)` `unique`), `name` (`varchar(180)`), `purpose` (`text`), `businessUseCase` (`text`), `howToUseStepsJson` (`jsonb` `string[]`), `requiredPermissionsJson` (`jsonb` `string[]`), `inputParametersText` (`text`), `outputResultText` (`text`), `apiEndpoint` (`varchar(180)`), `serviceFunction` (`varchar(180)`), `frontendComponent` (`varchar(180)`), `dbOperationsText` (`text`), `validationRulesText` (`text`), `errorScenariosText` (`text`), `crossModuleEffectsText` (`text`), `implementationStatus` (`guidanceVerificationStatusEnum`), `sourceRef` (`varchar(250)`), `status` (`guidancePublicationStatusEnum` default `'published'`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_features_module(moduleId)`, `idx_guidance_features_status(implementationStatus)`.

### 4.7 `guidance_workflows`
- Columns: `id` (PK), `moduleId` (FK `-> guidanceModules(cascade)`), `workflowCode` (`varchar(100)` `unique`), `name` (`varchar(180)`), `summary` (`text`), `triggerEvent` (`varchar(200)`), `stepsJson` (`jsonb` `{ stepOrder, title, actorRole, permissionCode?, actionDescription, statusAfter?, systemSideEffects? }[]`), `businessRulesJson` (`jsonb` `string[]`), `commonMistakesJson` (`jsonb` `string[]`), `implementationStatus` (`guidanceVerificationStatusEnum`), `sourceRef` (`varchar(250)`), `status` (`guidancePublicationStatusEnum` default `'published'`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_workflows_module(moduleId)`.

### 4.8 `guidance_module_relationships` (Interactive Connection Graph)
- Columns: `id` (PK), `sourceModuleId` (FK `-> guidanceModules(cascade)`), `targetModuleId` (FK `-> guidanceModules(cascade)`), `relationshipLabel` (`varchar(150)`), `purpose` (`text`), `dataTransferred` (`text`), `dbRelationshipRef` (`varchar(250)` — e.g. `amc_contracts.customer_id -> customers.id`), `apiOrServiceRef` (`varchar(250)`), `triggerAction` (`varchar(150)`), `direction` (`varchar(30)` default `'outgoing'`), `isMandatory` (`boolean` default `false`), `verificationStatus` (`guidanceVerificationStatusEnum`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_rel_source(sourceModuleId)`, `idx_guidance_rel_target(targetModuleId)`.

### 4.9 `guidance_impact_rules` (Operation-Wise Impact Analysis)
- Columns: `id` (PK), `moduleId` (FK `-> guidanceModules(cascade)`), `operationType` (`varchar(40)` — `create | edit | status_change | approve | reject | cancel | archive | delete | restore | renew | assign | reassign | export`), `operationTitle` (`varchar(180)`), `currentModuleChanges` (`text`), `affectedDbTablesJson` (`jsonb` `string[]`), `affectedModulesJson` (`jsonb` `{ moduleSlug, moduleName, impactLevel: 'direct'|'indirect'|'potential'|'none', detail }[]`), `triggeredNotificationsText` (`text`), `affectedReportsMetricsText` (`text`), `requiredPermissionsJson` (`jsonb` `string[]`), `historicalRecordBehavior` (`text`), `restrictionsText` (`text`), `isReversible` (`boolean` default `false`), `reversalInstructions` (`text`), `failureHandlingText` (`text`), `overallImpactLevel` (`guidanceImpactLevelEnum`), `sourceRef` (`varchar(250)`), `verificationStatus` (`guidanceVerificationStatusEnum`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_impact_mod_op(moduleId, operationType)`.

### 4.10 `guidance_faqs` (FAQs + Troubleshooting Items)
- Columns: `id` (PK), `moduleId` (FK `-> guidanceModules(set null)`), `entryKind` (`varchar(30)` default `'faq'` — `'faq' | 'troubleshooting'`), `category` (`varchar(80)`), `questionOrProblem` (`varchar(300)`), `answerOrResolution` (`text`), `possibleReason` (`text` nullable — troubleshooting), `resolutionStepsJson` (`jsonb` `string[]` — troubleshooting), `requiredPermissionCode` (`varchar(120)` nullable), `escalationRole` (`varchar(100)` nullable), `relatedFeatureName` (`varchar(150)` nullable), `searchKeywords` (`varchar(400)`), `helpfulCount` (`integer` default `0`), `notHelpfulCount` (`integer` default `0`), `status` (`guidancePublicationStatusEnum` default `'published'`), `visibleRoleCodesJson` (`jsonb` `string[]`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_faqs_module_kind(moduleId, entryKind, status)`.

### 4.11 `guidance_glossary` (Bilingual EN / GU Glossary)
- Columns: `id` (PK), `term` (`varchar(150)` `notNull().unique()`), `gujaratiTerm` (`varchar(180)` nullable), `shortDefinition` (`text` `notNull()`), `gujaratiExplanation` (`text` nullable), `businessMeaning` (`text` `notNull()`), `moduleId` (FK `-> guidanceModules(set null)`), `exampleUsage` (`text` nullable), `relatedTermsJson` (`jsonb` `string[]`), `status` (`guidancePublicationStatusEnum` default `'published'`), `actorColumns`, `auditTimestamps`.
- Indexes: `idx_guidance_glossary_module(moduleId)`.

### 4.12 Engagement & Announcement Tables (`guidance_favorites`, `guidance_feedback`, `guidance_views`, `guidance_announcements`)
- `guidance_favorites`: `id`, `userId` (FK `-> users(cascade)`), `articleId` (FK `-> guidanceArticles(cascade)`), `createdAt`. Unique `(userId, articleId)`; `idx_guidance_favorites_user(userId)`.
- `guidance_feedback`: `id`, `userId` (FK `-> users(set null)`), `targetType` (`varchar(30)` — `'article' | 'faq' | 'field'`), `targetId` (`uuid`), `isHelpful` (`boolean`), `comment` (`varchar(500)` nullable), `createdAt`. Index `idx_guidance_feedback_target(targetType, targetId)`.
- `guidance_views`: `id`, `articleId` (FK `-> guidanceArticles(cascade)`), `userId` (FK `-> users(set null)`), `viewedAt` (`timestamptz`). Index `idx_guidance_views_article_date(articleId, viewedAt)`.
- `guidance_announcements`: `id`, `title`, `message`, `severity` (`varchar(20)` — `'info' | 'warning' | 'important'`), `targetRoleCodesJson` (`jsonb` `string[]`), `relatedArticleId` (FK `-> guidanceArticles(set null)`), `startsAt`, `endsAt`, `isActive`, `actorColumns`, `auditTimestamps`.
