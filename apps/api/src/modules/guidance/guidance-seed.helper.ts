import { and, eq } from 'drizzle-orm';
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
  guidanceModules,
  guidanceWorkflows,
} from '../../db/schema/index.js';
import { GUIDANCE_SEED_CATEGORIES, GUIDANCE_SEED_MODULES } from './guidance-seed.data.js';
import {
  buildSeedModuleArticles,
  GUIDANCE_SEED_FAQS,
  GUIDANCE_SEED_FEATURES,
  GUIDANCE_SEED_FIELDS,
  GUIDANCE_SEED_GLOSSARY,
  GUIDANCE_SEED_IMPACTS,
  GUIDANCE_SEED_RELATIONSHIPS,
  GUIDANCE_SEED_WORKFLOWS,
} from './guidance-seed.data2.js';

let catalogSyncedOnce = false;
let syncPromise: Promise<{ modules: number; articles: number; fields: number }> | null = null;

/**
 * Idempotently syncs verified system Guidance metadata into PostgreSQL.
 * Preserves human-edited custom articles (`isSystemGuide = false`) and any admin status updates
 * when running lazily on first request, while upserting baseline catalog items cleanly.
 */
export async function syncGuidanceKnowledgeCatalog(
  force = false,
): Promise<{ modules: number; articles: number; fields: number }> {
  if (catalogSyncedOnce && !force) {
    return { modules: GUIDANCE_SEED_MODULES.length, articles: 0, fields: 0 };
  }
  if (syncPromise && !force) {
    return syncPromise;
  }

  const runSync = async () => {
    const db = getDb();
    const moduleIdBySlug = new Map<string, string>();
    const categoryIdBySlug = new Map<string, string>();

    for (const cat of GUIDANCE_SEED_CATEGORIES) {
      const [row] = await db
        .insert(guidanceCategories)
        .values({
          slug: cat.slug,
          name: cat.name,
          description: cat.description,
          iconName: cat.iconName,
          displayOrder: cat.displayOrder,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: guidanceCategories.slug,
          set: {
            name: cat.name,
            description: cat.description,
            iconName: cat.iconName,
            displayOrder: cat.displayOrder,
          },
        })
        .returning({ id: guidanceCategories.id, slug: guidanceCategories.slug });
      if (row) categoryIdBySlug.set(row.slug, row.id);
    }

    for (const mod of GUIDANCE_SEED_MODULES) {
      const [row] = await db
        .insert(guidanceModules)
        .values({
          slug: mod.slug,
          name: mod.name,
          summary: mod.summary,
          whyDeveloped: mod.whyDeveloped,
          problemSolved: mod.problemSolved,
          objectivesJson: mod.objectives,
          targetRolesJson: mod.targetRoles,
          businessOwnerRole: mod.businessOwnerRole,
          frontendBasePath: mod.frontendBasePath,
          backendApiPrefix: mod.backendApiPrefix,
          primaryTablesJson: mod.primaryTables,
          implementationStatus: mod.implementationStatus,
          requiredPermissionCode: mod.requiredPermissionCode,
          displayOrder: mod.displayOrder,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: guidanceModules.slug,
          set: {
            name: mod.name,
            summary: mod.summary,
            whyDeveloped: mod.whyDeveloped,
            problemSolved: mod.problemSolved,
            objectivesJson: mod.objectives,
            targetRolesJson: mod.targetRoles,
            businessOwnerRole: mod.businessOwnerRole,
            frontendBasePath: mod.frontendBasePath,
            backendApiPrefix: mod.backendApiPrefix,
            primaryTablesJson: mod.primaryTables,
            implementationStatus: mod.implementationStatus,
            requiredPermissionCode: mod.requiredPermissionCode,
            displayOrder: mod.displayOrder,
          },
        })
        .returning({ id: guidanceModules.id, slug: guidanceModules.slug });
      if (row) moduleIdBySlug.set(row.slug, row.id);
    }

    const seedArticles = buildSeedModuleArticles();
    const now = new Date();
    for (const art of seedArticles) {
      const moduleId = art.moduleSlug ? (moduleIdBySlug.get(art.moduleSlug) ?? null) : null;
      const categoryId = categoryIdBySlug.get(art.categorySlug) ?? null;

      const [existing] = await db
        .select({ id: guidanceArticles.id })
        .from(guidanceArticles)
        .where(eq(guidanceArticles.slug, art.slug))
        .limit(1);

      if (!existing) {
        const [inserted] = await db
          .insert(guidanceArticles)
          .values({
            slug: art.slug,
            title: art.title,
            summary: art.summary,
            articleType: art.articleType,
            moduleId,
            categoryId,
            status: 'published',
            verificationStatus: art.verificationStatus,
            contentBlocksJson: art.contentBlocks,
            searchTagsJson: art.searchTags,
            visibleRoleCodesJson: art.visibleRoleCodes ?? [],
            requiredPermissionCode: art.requiredPermissionCode ?? null,
            relatedArticleSlugsJson: art.relatedArticleSlugs ?? [],
            sourceReferencesJson: art.sourceReferences,
            estimatedReadMinutes: art.estimatedReadMinutes,
            isQuickStart: art.isQuickStart ?? false,
            isPopular: art.isPopular ?? false,
            isSystemGuide: true,
            currentVersion: 1,
            publishedAt: now,
          })
          .returning({ id: guidanceArticles.id });

        if (inserted) {
          await db
            .insert(guidanceArticleVersions)
            .values({
              articleId: inserted.id,
              versionNumber: 1,
              title: art.title,
              summary: art.summary,
              contentBlocksJson: art.contentBlocks,
              statusAtSnapshot: 'published',
              changeNote: 'Initial system-verified catalog baseline',
            })
            .onConflictDoNothing();
        }
      }
    }

    for (const fld of GUIDANCE_SEED_FIELDS) {
      const moduleId = moduleIdBySlug.get(fld.moduleSlug);
      if (!moduleId) continue;

      await db
        .insert(guidanceFields)
        .values({
          moduleId,
          pageName: fld.pageName,
          formName: fld.formName,
          fieldName: fld.fieldName,
          displayLabel: fld.displayLabel,
          fieldType: fld.fieldType,
          isRequired: fld.isRequired,
          isAutoGenerated: fld.isAutoGenerated ?? false,
          isEditable: fld.isEditable ?? true,
          editableRolesJson: fld.editableRoles ?? [],
          purpose: fld.purpose,
          whyExists: fld.whyExists,
          howToEnter: fld.howToEnter,
          validFormat: fld.validFormat ?? null,
          exampleValue: fld.exampleValue ?? null,
          defaultValue: fld.defaultValue ?? null,
          validationRulesText: fld.validationRulesText ?? null,
          dbColumnName: fld.dbColumnName ?? null,
          dbTableName: fld.dbTableName ?? null,
          dataSourceDescription: fld.dataSourceDescription ?? null,
          fieldDependenciesText: fld.fieldDependenciesText ?? null,
          crossModuleImpactText: fld.crossModuleImpactText ?? null,
          commonMistakesText: fld.commonMistakesText ?? null,
          verificationStatus: fld.verificationStatus ?? 'verified_implemented',
          sourceRef: fld.sourceRef ?? null,
          status: 'published',
        })
        .onConflictDoNothing();
    }

    for (const feat of GUIDANCE_SEED_FEATURES) {
      const moduleId = moduleIdBySlug.get(feat.moduleSlug);
      if (!moduleId) continue;

      await db
        .insert(guidanceFeatures)
        .values({
          moduleId,
          featureCode: feat.featureCode,
          name: feat.name,
          purpose: feat.purpose,
          businessUseCase: feat.businessUseCase,
          howToUseStepsJson: feat.howToUseSteps,
          requiredPermissionsJson: feat.requiredPermissions,
          inputParametersText: feat.inputParametersText ?? null,
          outputResultText: feat.outputResultText ?? null,
          apiEndpoint: feat.apiEndpoint ?? null,
          serviceFunction: feat.serviceFunction ?? null,
          frontendComponent: feat.frontendComponent ?? null,
          dbOperationsText: feat.dbOperationsText ?? null,
          validationRulesText: feat.validationRulesText ?? null,
          errorScenariosText: feat.errorScenariosText ?? null,
          crossModuleEffectsText: feat.crossModuleEffectsText ?? null,
          implementationStatus: feat.implementationStatus ?? 'verified_implemented',
          sourceRef: feat.sourceRef ?? null,
          status: 'published',
        })
        .onConflictDoNothing();
    }

    for (const wf of GUIDANCE_SEED_WORKFLOWS) {
      const moduleId = moduleIdBySlug.get(wf.moduleSlug);
      if (!moduleId) continue;

      await db
        .insert(guidanceWorkflows)
        .values({
          moduleId,
          workflowCode: wf.workflowCode,
          name: wf.name,
          summary: wf.summary,
          triggerEvent: wf.triggerEvent,
          stepsJson: wf.steps,
          businessRulesJson: wf.businessRules,
          commonMistakesJson: wf.commonMistakes,
          implementationStatus: wf.implementationStatus ?? 'verified_implemented',
          sourceRef: wf.sourceRef ?? null,
          status: 'published',
        })
        .onConflictDoNothing();
    }

    const existingRels = await db
      .select({ id: guidanceModuleRelationships.id })
      .from(guidanceModuleRelationships)
      .limit(1);

    if (existingRels.length === 0 || force) {
      for (const rel of GUIDANCE_SEED_RELATIONSHIPS) {
        const sourceModuleId = moduleIdBySlug.get(rel.sourceModuleSlug);
        const targetModuleId = moduleIdBySlug.get(rel.targetModuleSlug);
        if (!sourceModuleId || !targetModuleId) continue;

        const [dup] = await db
          .select({ id: guidanceModuleRelationships.id })
          .from(guidanceModuleRelationships)
          .where(
            and(
              eq(guidanceModuleRelationships.sourceModuleId, sourceModuleId),
              eq(guidanceModuleRelationships.targetModuleId, targetModuleId),
              eq(guidanceModuleRelationships.relationshipLabel, rel.relationshipLabel),
            ),
          )
          .limit(1);

        if (!dup) {
          await db.insert(guidanceModuleRelationships).values({
            sourceModuleId,
            targetModuleId,
            relationshipLabel: rel.relationshipLabel,
            purpose: rel.purpose,
            dataTransferred: rel.dataTransferred,
            dbRelationshipRef: rel.dbRelationshipRef ?? null,
            apiOrServiceRef: rel.apiOrServiceRef ?? null,
            triggerAction: rel.triggerAction ?? null,
            direction: rel.direction ?? 'outgoing',
            isMandatory: rel.isMandatory ?? false,
            verificationStatus: rel.verificationStatus ?? 'verified_implemented',
          });
        }
      }
    }

    for (const imp of GUIDANCE_SEED_IMPACTS) {
      const moduleId = moduleIdBySlug.get(imp.moduleSlug);
      if (!moduleId) continue;

      const [dup] = await db
        .select({ id: guidanceImpactRules.id })
        .from(guidanceImpactRules)
        .where(
          and(
            eq(guidanceImpactRules.moduleId, moduleId),
            eq(guidanceImpactRules.operationType, imp.operationType),
            eq(guidanceImpactRules.operationTitle, imp.operationTitle),
          ),
        )
        .limit(1);

      if (!dup) {
        await db.insert(guidanceImpactRules).values({
          moduleId,
          operationType: imp.operationType,
          operationTitle: imp.operationTitle,
          currentModuleChanges: imp.currentModuleChanges,
          affectedDbTablesJson: imp.affectedDbTables,
          affectedModulesJson: imp.affectedModules,
          triggeredNotificationsText: imp.triggeredNotificationsText ?? null,
          affectedReportsMetricsText: imp.affectedReportsMetricsText ?? null,
          requiredPermissionsJson: imp.requiredPermissions,
          historicalRecordBehavior: imp.historicalRecordBehavior,
          restrictionsText: imp.restrictionsText ?? null,
          isReversible: imp.isReversible,
          reversalInstructions: imp.reversalInstructions ?? null,
          failureHandlingText: imp.failureHandlingText ?? null,
          overallImpactLevel: imp.overallImpactLevel,
          sourceRef: imp.sourceRef ?? null,
          verificationStatus: imp.verificationStatus ?? 'verified_implemented',
        });
      }
    }

    for (const faq of GUIDANCE_SEED_FAQS) {
      const moduleId = faq.moduleSlug ? (moduleIdBySlug.get(faq.moduleSlug) ?? null) : null;
      const [dup] = await db
        .select({ id: guidanceFaqs.id })
        .from(guidanceFaqs)
        .where(eq(guidanceFaqs.questionOrProblem, faq.questionOrProblem))
        .limit(1);
      if (!dup) {
        await db.insert(guidanceFaqs).values({
          moduleId,
          entryKind: faq.entryKind,
          category: faq.category,
          questionOrProblem: faq.questionOrProblem,
          answerOrResolution: faq.answerOrResolution,
          possibleReason: faq.possibleReason ?? null,
          resolutionStepsJson: faq.resolutionSteps ?? [],
          requiredPermissionCode: faq.requiredPermissionCode ?? null,
          escalationRole: faq.escalationRole ?? null,
          relatedFeatureName: faq.relatedFeatureName ?? null,
          searchKeywords: faq.searchKeywords ?? null,
          status: 'published',
          visibleRoleCodesJson: [],
        });
      }
    }

    for (const term of GUIDANCE_SEED_GLOSSARY) {
      const moduleId = term.moduleSlug ? (moduleIdBySlug.get(term.moduleSlug) ?? null) : null;
      await db
        .insert(guidanceGlossary)
        .values({
          term: term.term,
          gujaratiTerm: term.gujaratiTerm,
          shortDefinition: term.shortDefinition,
          gujaratiExplanation: term.gujaratiExplanation,
          businessMeaning: term.businessMeaning,
          moduleId,
          exampleUsage: term.exampleUsage ?? null,
          relatedTermsJson: term.relatedTerms ?? [],
          status: 'published',
        })
        .onConflictDoNothing();
    }

    const existingAnnouncements = await db
      .select({ id: guidanceAnnouncements.id })
      .from(guidanceAnnouncements)
      .limit(1);

    if (existingAnnouncements.length === 0) {
      const [amcTutorial] = await db
        .select({ id: guidanceArticles.id })
        .from(guidanceArticles)
        .where(eq(guidanceArticles.slug, 'tutorial-create-amc-contract'))
        .limit(1);

      await db.insert(guidanceAnnouncements).values([
        {
          title: 'Welcome to Revotek ERP Guidance & Knowledge Center',
          message:
            'Explore code-verified Module Guides, Field Dictionary tooltips, Cross-Module Impact rules, and bilingual English + Gujarati glossary explanations.',
          severity: 'info',
          targetRoleCodesJson: [],
          relatedArticleId: amcTutorial?.id ?? null,
          isActive: true,
        },
      ]);
    }

    catalogSyncedOnce = true;
    return {
      modules: GUIDANCE_SEED_MODULES.length,
      articles: seedArticles.length,
      fields: GUIDANCE_SEED_FIELDS.length,
    };
  };

  syncPromise = runSync().finally(() => {
    syncPromise = null;
  });

  return syncPromise;
}
