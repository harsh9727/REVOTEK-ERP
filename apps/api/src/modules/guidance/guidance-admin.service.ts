import { and, desc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type {
  createGuidanceArticleSchema,
  guidanceArticleWorkflowActionSchema,
  updateGuidanceArticleSchema,
  updateGuidanceSettingsSchema,
  upsertGuidanceAnnouncementSchema,
  upsertGuidanceCategorySchema,
  upsertGuidanceFaqSchema,
  upsertGuidanceFeatureSchema,
  upsertGuidanceFieldSchema,
  upsertGuidanceGlossarySchema,
  upsertGuidanceImpactRuleSchema,
  upsertGuidanceRelationshipSchema,
  upsertGuidanceWorkflowSchema,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  guidanceAnnouncements,
  guidanceArticles,
  guidanceArticleVersions,
  guidanceCategories,
  guidanceFaqs,
  guidanceFeatures,
  guidanceFields,
  guidanceGlossary,
  guidanceImpactRules,
  guidanceModuleRelationships,
  guidanceWorkflows,
} from '../../db/schema/index.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { recordAuditEvent } from '../audit/audit.service.js';
import type { AuthContext } from '../auth/auth.context.js';
import { dispatchDomainEvent } from '../notifications/notification-dispatcher.service.js';
import { guidanceRepository } from './guidance.repository.js';
import { canDeleteGuidance, canPublishGuidance } from './guidance.scope.js';
import { syncGuidanceKnowledgeCatalog } from './guidance-seed.helper.js';

interface AuditMeta {
  ipAddress: string | null;
  requestId: string | null;
}

export const guidanceAdminService = {
  async createArticle(
    input: z.infer<typeof createGuidanceArticleSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const [dup] = await db
      .select({ id: guidanceArticles.id })
      .from(guidanceArticles)
      .where(eq(guidanceArticles.slug, input.slug))
      .limit(1);
    if (dup) {
      throw new ConflictError(`An article with slug "${input.slug}" already exists.`);
    }

    if (input.initialStatus === 'published' && !canPublishGuidance(auth)) {
      throw new ForbiddenError('Permission guidance.publish is required to publish directly.');
    }

    const settings = await guidanceRepository.getSettings();
    let finalStatus = input.initialStatus;
    if (finalStatus === 'published' && settings.requireReviewBeforePublish && !canPublishGuidance(auth)) {
      finalStatus = 'in_review';
    }

    const now = new Date();
    const [created] = await db
      .insert(guidanceArticles)
      .values({
        slug: input.slug,
        title: input.title,
        summary: input.summary,
        articleType: input.articleType,
        moduleId: input.moduleId ?? null,
        categoryId: input.categoryId ?? null,
        status: finalStatus,
        verificationStatus: input.verificationStatus,
        contentBlocksJson: input.contentBlocks,
        searchTagsJson: input.searchTags,
        visibleRoleCodesJson: input.visibleRoleCodes,
        requiredPermissionCode: input.requiredPermissionCode ?? null,
        relatedArticleSlugsJson: input.relatedArticleSlugs,
        sourceReferencesJson: input.sourceReferences,
        estimatedReadMinutes: input.estimatedReadMinutes,
        isQuickStart: input.isQuickStart,
        isPopular: input.isPopular,
        isSystemGuide: false,
        currentVersion: 1,
        authorUserId: auth.user.id,
        publishedByUserId: finalStatus === 'published' ? auth.user.id : null,
        publishedAt: finalStatus === 'published' ? now : null,
        coverMediaAssetId: input.coverMediaAssetId ?? null,
        createdBy: auth.user.id,
        updatedBy: auth.user.id,
      })
      .returning();

    if (created) {
      await db.insert(guidanceArticleVersions).values({
        articleId: created.id,
        versionNumber: 1,
        title: created.title,
        summary: created.summary,
        contentBlocksJson: created.contentBlocksJson,
        statusAtSnapshot: created.status,
        changeNote: input.changeNote ?? 'Initial version created',
        authorUserId: auth.user.id,
      });

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'guidance.article.create',
        entityType: 'guidance_article',
        entityId: created.id,
        afterData: { slug: created.slug, title: created.title, status: created.status },
        ...auditMeta,
      });
    }

    return created ? guidanceRepository.findArticleBySlugOrId(created.id, auth.user.id, true) : null;
  },

  async updateArticle(
    id: string,
    input: z.infer<typeof updateGuidanceArticleSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(guidanceArticles)
      .where(and(eq(guidanceArticles.id, id)))
      .limit(1);
    if (!existing) throw new NotFoundError('Guidance article not found');

    const nextVersion = existing.currentVersion + 1;
    const [updated] = await db
      .update(guidanceArticles)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.articleType !== undefined ? { articleType: input.articleType } : {}),
        ...(input.moduleId !== undefined ? { moduleId: input.moduleId } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.verificationStatus !== undefined ? { verificationStatus: input.verificationStatus } : {}),
        ...(input.contentBlocks !== undefined ? { contentBlocksJson: input.contentBlocks } : {}),
        ...(input.searchTags !== undefined ? { searchTagsJson: input.searchTags } : {}),
        ...(input.visibleRoleCodes !== undefined ? { visibleRoleCodesJson: input.visibleRoleCodes } : {}),
        ...(input.requiredPermissionCode !== undefined ? { requiredPermissionCode: input.requiredPermissionCode } : {}),
        ...(input.relatedArticleSlugs !== undefined ? { relatedArticleSlugsJson: input.relatedArticleSlugs } : {}),
        ...(input.sourceReferences !== undefined ? { sourceReferencesJson: input.sourceReferences } : {}),
        ...(input.estimatedReadMinutes !== undefined ? { estimatedReadMinutes: input.estimatedReadMinutes } : {}),
        ...(input.isQuickStart !== undefined ? { isQuickStart: input.isQuickStart } : {}),
        ...(input.isPopular !== undefined ? { isPopular: input.isPopular } : {}),
        ...(input.coverMediaAssetId !== undefined ? { coverMediaAssetId: input.coverMediaAssetId } : {}),
        currentVersion: nextVersion,
        updatedBy: auth.user.id,
        updatedAt: new Date(),
      })
      .where(eq(guidanceArticles.id, id))
      .returning();

    if (updated) {
      await db.insert(guidanceArticleVersions).values({
        articleId: updated.id,
        versionNumber: nextVersion,
        title: updated.title,
        summary: updated.summary,
        contentBlocksJson: updated.contentBlocksJson,
        statusAtSnapshot: updated.status,
        changeNote: input.changeNote ?? `Updated to version v${nextVersion}`,
        authorUserId: auth.user.id,
      });

      await recordAuditEvent({
        actorUserId: auth.user.id,
        action: 'guidance.article.update',
        entityType: 'guidance_article',
        entityId: updated.id,
        beforeData: { title: existing.title, version: existing.currentVersion },
        afterData: { title: updated.title, version: nextVersion },
        ...auditMeta,
      });
    }

    return guidanceRepository.findArticleBySlugOrId(id, auth.user.id, true);
  },

  async transitionArticleWorkflow(
    id: string,
    input: z.infer<typeof guidanceArticleWorkflowActionSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(guidanceArticles)
      .where(eq(guidanceArticles.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Guidance article not found');

    if (['approve', 'publish', 'unpublish'].includes(input.action) && !canPublishGuidance(auth)) {
      throw new ForbiddenError('Permission guidance.publish is required for approve/publish transitions.');
    }

    let nextStatus = existing.status;
    if (input.action === 'submit_review') nextStatus = 'in_review';
    else if (input.action === 'approve') nextStatus = 'approved';
    else if (input.action === 'publish') nextStatus = 'published';
    else if (input.action === 'unpublish') nextStatus = 'draft';
    else if (input.action === 'archive') nextStatus = 'archived';
    else if (input.action === 'restore') nextStatus = 'draft';

    const now = new Date();
    const [updated] = await db
      .update(guidanceArticles)
      .set({
        status: nextStatus,
        ...(input.action === 'approve' ? { reviewerUserId: auth.user.id } : {}),
        ...(input.action === 'publish'
          ? { publishedByUserId: auth.user.id, publishedAt: now }
          : {}),
        updatedBy: auth.user.id,
        updatedAt: now,
      })
      .where(eq(guidanceArticles.id, id))
      .returning();

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: `guidance.article.${input.action}`,
      entityType: 'guidance_article',
      entityId: id,
      beforeData: { status: existing.status },
      afterData: { status: nextStatus, note: input.note ?? null },
      ...auditMeta,
    });

    if (input.action === 'publish' && updated) {
      void dispatchDomainEvent({
        module: 'system',
        eventType: 'guidance.article_published',
        priority: 'low',
        title: `New Guide Published: ${updated.title}`,
        message: input.note ?? updated.summary,
        relatedEntityType: 'guidance_article',
        relatedEntityId: updated.id,
        actionPath: `/guidance/guides/${updated.slug}`,
        requiredPermission: 'guidance.read',
        createdByUserId: auth.user.id,
      }).catch(() => {});
    }

    return guidanceRepository.findArticleBySlugOrId(id, auth.user.id, true);
  },

  async listVersions(articleId: string) {
    return guidanceRepository.listArticleVersions(articleId);
  },

  async restoreVersion(
    articleId: string,
    versionId: string,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const [versionRow] = await db
      .select()
      .from(guidanceArticleVersions)
      .where(
        and(
          eq(guidanceArticleVersions.articleId, articleId),
          eq(guidanceArticleVersions.id, versionId),
        ),
      )
      .limit(1);

    if (!versionRow) throw new NotFoundError('Article version snapshot not found');

    const [existing] = await db
      .select()
      .from(guidanceArticles)
      .where(eq(guidanceArticles.id, articleId))
      .limit(1);
    if (!existing) throw new NotFoundError('Guidance article not found');

    const nextVersion = existing.currentVersion + 1;
    await db
      .update(guidanceArticles)
      .set({
        title: versionRow.title,
        summary: versionRow.summary,
        contentBlocksJson: versionRow.contentBlocksJson,
        status: 'draft',
        currentVersion: nextVersion,
        updatedBy: auth.user.id,
        updatedAt: new Date(),
      })
      .where(eq(guidanceArticles.id, articleId));

    await db.insert(guidanceArticleVersions).values({
      articleId,
      versionNumber: nextVersion,
      title: versionRow.title,
      summary: versionRow.summary,
      contentBlocksJson: versionRow.contentBlocksJson,
      statusAtSnapshot: 'draft',
      changeNote: `Restored from v${versionRow.versionNumber}`,
      authorUserId: auth.user.id,
    });

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.article.restore_version',
      entityType: 'guidance_article',
      entityId: articleId,
      afterData: { restoredFromVersion: versionRow.versionNumber, newVersion: nextVersion },
      ...auditMeta,
    });

    return guidanceRepository.findArticleBySlugOrId(articleId, auth.user.id, true);
  },

  async deleteArticle(id: string, auth: AuthContext, auditMeta: AuditMeta) {
    if (!canDeleteGuidance(auth)) {
      throw new ForbiddenError('Permission guidance.delete is required to delete articles.');
    }
    const db = getDb();
    const [existing] = await db
      .select()
      .from(guidanceArticles)
      .where(eq(guidanceArticles.id, id))
      .limit(1);
    if (!existing) throw new NotFoundError('Guidance article not found');

    if (existing.isSystemGuide) {
      throw new BadRequestError('Core system guides cannot be deleted; archive them instead.');
    }
    if (existing.status === 'published') {
      throw new BadRequestError('Unpublish or archive the article before deleting it.');
    }

    await db
      .update(guidanceArticles)
      .set({ deletedAt: new Date(), updatedBy: auth.user.id })
      .where(eq(guidanceArticles.id, id));

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.article.delete',
      entityType: 'guidance_article',
      entityId: id,
      beforeData: { slug: existing.slug, status: existing.status },
      ...auditMeta,
    });

    return { deleted: true, id };
  },

  async upsertField(
    id: string | null,
    input: z.infer<typeof upsertGuidanceFieldSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      moduleId: input.moduleId,
      pageName: input.pageName,
      formName: input.formName,
      fieldName: input.fieldName,
      displayLabel: input.displayLabel,
      fieldType: input.fieldType,
      isRequired: input.isRequired,
      isAutoGenerated: input.isAutoGenerated,
      isEditable: input.isEditable,
      editableRolesJson: input.editableRoles,
      purpose: input.purpose,
      whyExists: input.whyExists,
      howToEnter: input.howToEnter,
      validFormat: input.validFormat ?? null,
      exampleValue: input.exampleValue ?? null,
      defaultValue: input.defaultValue ?? null,
      validationRulesText: input.validationRulesText ?? null,
      dbColumnName: input.dbColumnName ?? null,
      dbTableName: input.dbTableName ?? null,
      dataSourceDescription: input.dataSourceDescription ?? null,
      fieldDependenciesText: input.fieldDependenciesText ?? null,
      crossModuleImpactText: input.crossModuleImpactText ?? null,
      commonMistakesText: input.commonMistakesText ?? null,
      verificationStatus: input.verificationStatus,
      sourceRef: input.sourceRef ?? null,
      status: input.status,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceFields)
          .set(payload)
          .where(eq(guidanceFields.id, id))
          .returning()
      : await db
          .insert(guidanceFields)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Guidance field record not found');

    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.field.update' : 'guidance.field.create',
      entityType: 'guidance_field',
      entityId: saved.id,
      afterData: { fieldName: saved.fieldName, formName: saved.formName },
      ...auditMeta,
    });

    return guidanceRepository.findFieldById(saved.id);
  },

  async deleteField(id: string, auth: AuthContext, auditMeta: AuditMeta) {
    const db = getDb();
    const [deleted] = await db.delete(guidanceFields).where(eq(guidanceFields.id, id)).returning();
    if (!deleted) throw new NotFoundError('Guidance field not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.field.delete',
      entityType: 'guidance_field',
      entityId: id,
      ...auditMeta,
    });
    return { deleted: true, id };
  },

  async upsertFeature(
    id: string | null,
    input: z.infer<typeof upsertGuidanceFeatureSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      moduleId: input.moduleId,
      featureCode: input.featureCode,
      name: input.name,
      purpose: input.purpose,
      businessUseCase: input.businessUseCase,
      howToUseStepsJson: input.howToUseSteps,
      requiredPermissionsJson: input.requiredPermissions,
      inputParametersText: input.inputParametersText ?? null,
      outputResultText: input.outputResultText ?? null,
      apiEndpoint: input.apiEndpoint ?? null,
      serviceFunction: input.serviceFunction ?? null,
      frontendComponent: input.frontendComponent ?? null,
      dbOperationsText: input.dbOperationsText ?? null,
      validationRulesText: input.validationRulesText ?? null,
      errorScenariosText: input.errorScenariosText ?? null,
      crossModuleEffectsText: input.crossModuleEffectsText ?? null,
      implementationStatus: input.implementationStatus,
      sourceRef: input.sourceRef ?? null,
      status: input.status,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceFeatures)
          .set(payload)
          .where(eq(guidanceFeatures.id, id))
          .returning()
      : await db
          .insert(guidanceFeatures)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Feature entry not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.feature.update' : 'guidance.feature.create',
      entityType: 'guidance_feature',
      entityId: saved.id,
      afterData: { featureCode: saved.featureCode, name: saved.name },
      ...auditMeta,
    });
    return saved;
  },

  async upsertWorkflow(
    id: string | null,
    input: z.infer<typeof upsertGuidanceWorkflowSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      moduleId: input.moduleId,
      workflowCode: input.workflowCode,
      name: input.name,
      summary: input.summary,
      triggerEvent: input.triggerEvent,
      stepsJson: input.steps,
      businessRulesJson: input.businessRules,
      commonMistakesJson: input.commonMistakes,
      implementationStatus: input.implementationStatus,
      sourceRef: input.sourceRef ?? null,
      status: input.status,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceWorkflows)
          .set(payload)
          .where(eq(guidanceWorkflows.id, id))
          .returning()
      : await db
          .insert(guidanceWorkflows)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Workflow entry not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.workflow.update' : 'guidance.workflow.create',
      entityType: 'guidance_workflow',
      entityId: saved.id,
      afterData: { workflowCode: saved.workflowCode, name: saved.name },
      ...auditMeta,
    });
    return saved;
  },

  async upsertRelationship(
    id: string | null,
    input: z.infer<typeof upsertGuidanceRelationshipSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      sourceModuleId: input.sourceModuleId,
      targetModuleId: input.targetModuleId,
      relationshipLabel: input.relationshipLabel,
      purpose: input.purpose,
      dataTransferred: input.dataTransferred,
      dbRelationshipRef: input.dbRelationshipRef ?? null,
      apiOrServiceRef: input.apiOrServiceRef ?? null,
      triggerAction: input.triggerAction ?? null,
      direction: input.direction,
      isMandatory: input.isMandatory,
      verificationStatus: input.verificationStatus,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceModuleRelationships)
          .set(payload)
          .where(eq(guidanceModuleRelationships.id, id))
          .returning()
      : await db
          .insert(guidanceModuleRelationships)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Module relationship not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.relationship.update' : 'guidance.relationship.create',
      entityType: 'guidance_relationship',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async upsertImpactRule(
    id: string | null,
    input: z.infer<typeof upsertGuidanceImpactRuleSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      moduleId: input.moduleId,
      operationType: input.operationType,
      operationTitle: input.operationTitle,
      currentModuleChanges: input.currentModuleChanges,
      affectedDbTablesJson: input.affectedDbTables,
      affectedModulesJson: input.affectedModules,
      triggeredNotificationsText: input.triggeredNotificationsText ?? null,
      affectedReportsMetricsText: input.affectedReportsMetricsText ?? null,
      requiredPermissionsJson: input.requiredPermissions,
      historicalRecordBehavior: input.historicalRecordBehavior,
      restrictionsText: input.restrictionsText ?? null,
      isReversible: input.isReversible,
      reversalInstructions: input.reversalInstructions ?? null,
      failureHandlingText: input.failureHandlingText ?? null,
      overallImpactLevel: input.overallImpactLevel,
      sourceRef: input.sourceRef ?? null,
      verificationStatus: input.verificationStatus,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceImpactRules)
          .set(payload)
          .where(eq(guidanceImpactRules.id, id))
          .returning()
      : await db
          .insert(guidanceImpactRules)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Impact rule not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.impact_rule.update' : 'guidance.impact_rule.create',
      entityType: 'guidance_impact_rule',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async upsertFaq(
    id: string | null,
    input: z.infer<typeof upsertGuidanceFaqSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      moduleId: input.moduleId ?? null,
      entryKind: input.entryKind,
      category: input.category,
      questionOrProblem: input.questionOrProblem,
      answerOrResolution: input.answerOrResolution,
      possibleReason: input.possibleReason ?? null,
      resolutionStepsJson: input.resolutionSteps,
      requiredPermissionCode: input.requiredPermissionCode ?? null,
      escalationRole: input.escalationRole ?? null,
      relatedFeatureName: input.relatedFeatureName ?? null,
      searchKeywords: input.searchKeywords ?? null,
      status: input.status,
      visibleRoleCodesJson: input.visibleRoleCodes,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db.update(guidanceFaqs).set(payload).where(eq(guidanceFaqs.id, id)).returning()
      : await db
          .insert(guidanceFaqs)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('FAQ item not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.faq.update' : 'guidance.faq.create',
      entityType: 'guidance_faq',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async deleteFaq(id: string, auth: AuthContext, auditMeta: AuditMeta) {
    const db = getDb();
    const [deleted] = await db.delete(guidanceFaqs).where(eq(guidanceFaqs.id, id)).returning();
    if (!deleted) throw new NotFoundError('FAQ item not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.faq.delete',
      entityType: 'guidance_faq',
      entityId: id,
      ...auditMeta,
    });
    return { deleted: true, id };
  },

  async upsertGlossary(
    id: string | null,
    input: z.infer<typeof upsertGuidanceGlossarySchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      term: input.term,
      gujaratiTerm: input.gujaratiTerm ?? null,
      shortDefinition: input.shortDefinition,
      gujaratiExplanation: input.gujaratiExplanation ?? null,
      businessMeaning: input.businessMeaning,
      moduleId: input.moduleId ?? null,
      exampleUsage: input.exampleUsage ?? null,
      relatedTermsJson: input.relatedTerms,
      status: input.status,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceGlossary)
          .set(payload)
          .where(eq(guidanceGlossary.id, id))
          .returning()
      : await db
          .insert(guidanceGlossary)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Glossary item not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.glossary.update' : 'guidance.glossary.create',
      entityType: 'guidance_glossary',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async deleteGlossary(id: string, auth: AuthContext, auditMeta: AuditMeta) {
    const db = getDb();
    const [deleted] = await db
      .delete(guidanceGlossary)
      .where(eq(guidanceGlossary.id, id))
      .returning();
    if (!deleted) throw new NotFoundError('Glossary term not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.glossary.delete',
      entityType: 'guidance_glossary',
      entityId: id,
      ...auditMeta,
    });
    return { deleted: true, id };
  },

  async upsertCategory(
    id: string | null,
    input: z.infer<typeof upsertGuidanceCategorySchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      slug: input.slug,
      name: input.name,
      description: input.description ?? null,
      iconName: input.iconName ?? null,
      displayOrder: input.displayOrder,
      isActive: input.isActive,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceCategories)
          .set(payload)
          .where(eq(guidanceCategories.id, id))
          .returning()
      : await db
          .insert(guidanceCategories)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Category not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.category.update' : 'guidance.category.create',
      entityType: 'guidance_category',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async listAllAnnouncementsAdmin() {
    const db = getDb();
    return db.select().from(guidanceAnnouncements).orderBy(desc(guidanceAnnouncements.updatedAt));
  },

  async upsertAnnouncement(
    id: string | null,
    input: z.infer<typeof upsertGuidanceAnnouncementSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const db = getDb();
    const payload = {
      title: input.title,
      message: input.message,
      severity: input.severity,
      targetRoleCodesJson: input.targetRoleCodes,
      relatedArticleId: input.relatedArticleId ?? null,
      startsAt: input.startsAt ? new Date(input.startsAt) : null,
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
      isActive: input.isActive,
      updatedBy: auth.user.id,
      updatedAt: new Date(),
    };

    const [saved] = id
      ? await db
          .update(guidanceAnnouncements)
          .set(payload)
          .where(eq(guidanceAnnouncements.id, id))
          .returning()
      : await db
          .insert(guidanceAnnouncements)
          .values({ ...payload, createdBy: auth.user.id })
          .returning();

    if (!saved) throw new NotFoundError('Announcement not found');
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: id ? 'guidance.announcement.update' : 'guidance.announcement.create',
      entityType: 'guidance_announcement',
      entityId: saved.id,
      ...auditMeta,
    });
    return saved;
  },

  async syncCatalog(auth: AuthContext, auditMeta: AuditMeta) {
    const stats = await syncGuidanceKnowledgeCatalog(true);
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.catalog.sync',
      entityType: 'guidance_catalog',
      afterData: stats,
      ...auditMeta,
    });
    return stats;
  },

  async updateSettings(
    input: z.infer<typeof updateGuidanceSettingsSchema>,
    auth: AuthContext,
    auditMeta: AuditMeta,
  ) {
    const before = await guidanceRepository.getSettings();
    const updated = await guidanceRepository.upsertSettings(input, auth.user.id);
    await recordAuditEvent({
      actorUserId: auth.user.id,
      action: 'guidance.settings.update',
      entityType: 'system_setting',
      entityId: 'guidance_settings',
      beforeData: before,
      afterData: updated,
      ...auditMeta,
    });
    return updated;
  },
};
