import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import type {
  GuidanceAnnouncementItem,
  GuidanceArticleDetail,
  GuidanceArticleSummary,
  GuidanceArticleVersionItem,
  GuidanceCategoryItem,
  GuidanceFaqItem,
  GuidanceFeatureItem,
  GuidanceFieldItem,
  GuidanceGlossaryItem,
  GuidanceImpactRuleItem,
  GuidanceModuleItem,
  GuidanceModuleRelationshipItem,
  GuidanceSearchResultItem,
  GuidanceSettingsConfig,
  GuidanceWorkflowItem,
  ListGuidanceArticlesQuery,
  ListGuidanceFaqsQuery,
  ListGuidanceFeaturesQuery,
  ListGuidanceFieldsQuery,
  ListGuidanceGlossaryQuery,
  ListGuidanceImpactQuery,
  ListGuidanceWorkflowsQuery,
} from '@revotek/shared';
import { getDb } from '../../db/index.js';
import {
  guidanceAnnouncements,
  guidanceArticles,
  guidanceArticleVersions,
  guidanceCategories,
  guidanceFaqs,
  guidanceFavorites,
  guidanceFeatures,
  guidanceFeedback,
  guidanceFields,
  guidanceGlossary,
  guidanceImpactRules,
  guidanceModuleRelationships,
  guidanceModules,
  guidanceViews,
  guidanceWorkflows,
  systemSettings,
  users,
} from '../../db/schema/index.js';

export const DEFAULT_GUIDANCE_SETTINGS: GuidanceSettingsConfig = {
  defaultLanguage: 'bilingual',
  enableFeedback: true,
  enableViewTracking: true,
  showVerificationBadges: true,
  showTechnicalReferencesToAll: false,
  requireReviewBeforePublish: true,
  recentDaysWindow: 30,
};

function mapModuleRow(row: typeof guidanceModules.$inferSelect): GuidanceModuleItem {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    summary: row.summary,
    whyDeveloped: row.whyDeveloped,
    problemSolved: row.problemSolved,
    objectives: row.objectivesJson ?? [],
    targetRoles: row.targetRolesJson ?? [],
    businessOwnerRole: row.businessOwnerRole ?? null,
    frontendBasePath: row.frontendBasePath ?? null,
    backendApiPrefix: row.backendApiPrefix ?? null,
    primaryTables: row.primaryTablesJson ?? [],
    implementationStatus: row.implementationStatus,
    requiredPermissionCode: row.requiredPermissionCode ?? null,
    displayOrder: row.displayOrder,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const guidanceRepository = {
  async listModules(): Promise<GuidanceModuleItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(guidanceModules)
      .where(eq(guidanceModules.isActive, true))
      .orderBy(asc(guidanceModules.displayOrder), asc(guidanceModules.name));

    const [artCounts, fieldCounts, featCounts, wfCounts] = await Promise.all([
      db
        .select({ moduleId: guidanceArticles.moduleId, total: count() })
        .from(guidanceArticles)
        .where(and(eq(guidanceArticles.status, 'published'), isNull(guidanceArticles.deletedAt)))
        .groupBy(guidanceArticles.moduleId),
      db
        .select({ moduleId: guidanceFields.moduleId, total: count() })
        .from(guidanceFields)
        .where(eq(guidanceFields.status, 'published'))
        .groupBy(guidanceFields.moduleId),
      db
        .select({ moduleId: guidanceFeatures.moduleId, total: count() })
        .from(guidanceFeatures)
        .where(eq(guidanceFeatures.status, 'published'))
        .groupBy(guidanceFeatures.moduleId),
      db
        .select({ moduleId: guidanceWorkflows.moduleId, total: count() })
        .from(guidanceWorkflows)
        .where(eq(guidanceWorkflows.status, 'published'))
        .groupBy(guidanceWorkflows.moduleId),
    ]);

    const artMap = new Map(artCounts.filter((c) => c.moduleId).map((c) => [c.moduleId!, Number(c.total)]));
    const fieldMap = new Map(fieldCounts.map((c) => [c.moduleId, Number(c.total)]));
    const featMap = new Map(featCounts.map((c) => [c.moduleId, Number(c.total)]));
    const wfMap = new Map(wfCounts.map((c) => [c.moduleId, Number(c.total)]));

    return rows.map((r) => ({
      ...mapModuleRow(r),
      articleCount: artMap.get(r.id) ?? 0,
      fieldCount: fieldMap.get(r.id) ?? 0,
      featureCount: featMap.get(r.id) ?? 0,
      workflowCount: wfMap.get(r.id) ?? 0,
    }));
  },

  async findModuleBySlug(slug: string): Promise<GuidanceModuleItem | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(guidanceModules)
      .where(eq(guidanceModules.slug, slug))
      .limit(1);
    return row ? mapModuleRow(row) : null;
  },

  async findModuleById(id: string): Promise<GuidanceModuleItem | null> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(guidanceModules)
      .where(eq(guidanceModules.id, id))
      .limit(1);
    return row ? mapModuleRow(row) : null;
  },

  async listCategories(): Promise<GuidanceCategoryItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(guidanceCategories)
      .where(eq(guidanceCategories.isActive, true))
      .orderBy(asc(guidanceCategories.displayOrder), asc(guidanceCategories.name));

    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description ?? null,
      iconName: r.iconName ?? null,
      displayOrder: r.displayOrder,
      isActive: r.isActive,
    }));
  },

  async listArticles(
    query: Partial<ListGuidanceArticlesQuery> & { includeDrafts?: boolean; userId: string },
  ): Promise<GuidanceArticleSummary[]> {
    const db = getDb();
    const conditions = [isNull(guidanceArticles.deletedAt)];

    if (!query.includeDrafts) {
      conditions.push(eq(guidanceArticles.status, 'published'));
    } else if (query.status) {
      conditions.push(eq(guidanceArticles.status, query.status));
    }

    if (query.articleType) {
      conditions.push(eq(guidanceArticles.articleType, query.articleType));
    }
    if (query.mode === 'quick_start') {
      conditions.push(eq(guidanceArticles.isQuickStart, true));
    }
    if (query.mode === 'popular') {
      conditions.push(eq(guidanceArticles.isPopular, true));
    }
    if (query.search) {
      const pattern = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceArticles.title, pattern),
          ilike(guidanceArticles.summary, pattern),
          sql`${guidanceArticles.searchTagsJson}::text ILIKE ${pattern}`,
        )!,
      );
    }

    const favRows = await db
      .select({ articleId: guidanceFavorites.articleId })
      .from(guidanceFavorites)
      .where(eq(guidanceFavorites.userId, query.userId));
    const favSet = new Set(favRows.map((f) => f.articleId));

    if (query.mode === 'favorites') {
      if (favSet.size === 0) return [];
      conditions.push(inArray(guidanceArticles.id, Array.from(favSet)));
    }

    const orderByClause =
      query.mode === 'popular'
        ? [desc(guidanceArticles.viewCount), desc(guidanceArticles.updatedAt)]
        : [desc(guidanceArticles.updatedAt), asc(guidanceArticles.title)];

    const rows = await db
      .select({
        article: guidanceArticles,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
        categorySlug: guidanceCategories.slug,
        categoryName: guidanceCategories.name,
      })
      .from(guidanceArticles)
      .leftJoin(guidanceModules, eq(guidanceArticles.moduleId, guidanceModules.id))
      .leftJoin(guidanceCategories, eq(guidanceArticles.categoryId, guidanceCategories.id))
      .where(and(...conditions))
      .orderBy(...orderByClause);

    return rows
      .filter((r) => {
        if (query.moduleSlug && r.moduleSlug !== query.moduleSlug) return false;
        if (query.categorySlug && r.categorySlug !== query.categorySlug) return false;
        return true;
      })
      .map((r) => ({
        id: r.article.id,
        slug: r.article.slug,
        title: r.article.title,
        summary: r.article.summary,
        articleType: r.article.articleType,
        moduleId: r.article.moduleId ?? null,
        moduleSlug: r.moduleSlug ?? null,
        moduleName: r.moduleName ?? null,
        categoryId: r.article.categoryId ?? null,
        categoryName: r.categoryName ?? null,
        status: r.article.status,
        verificationStatus: r.article.verificationStatus,
        searchTags: r.article.searchTagsJson ?? [],
        visibleRoleCodes: r.article.visibleRoleCodesJson ?? [],
        requiredPermissionCode: r.article.requiredPermissionCode ?? null,
        estimatedReadMinutes: r.article.estimatedReadMinutes,
        isQuickStart: r.article.isQuickStart,
        isPopular: r.article.isPopular,
        isSystemGuide: r.article.isSystemGuide,
        currentVersion: r.article.currentVersion,
        viewCount: r.article.viewCount,
        helpfulCount: r.article.helpfulCount,
        notHelpfulCount: r.article.notHelpfulCount,
        isFavorited: favSet.has(r.article.id),
        publishedAt: r.article.publishedAt ? r.article.publishedAt.toISOString() : null,
        updatedAt: r.article.updatedAt.toISOString(),
      }));
  },

  async findArticleBySlugOrId(
    slugOrId: string,
    userId: string,
    includeDrafts: boolean,
  ): Promise<GuidanceArticleDetail | null> {
    const db = getDb();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      slugOrId,
    );
    const matchCond = isUuid ? eq(guidanceArticles.id, slugOrId) : eq(guidanceArticles.slug, slugOrId);

    const conditions = [matchCond, isNull(guidanceArticles.deletedAt)];
    if (!includeDrafts) {
      conditions.push(eq(guidanceArticles.status, 'published'));
    }

    const [row] = await db
      .select({
        article: guidanceArticles,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
        categoryName: guidanceCategories.name,
      })
      .from(guidanceArticles)
      .leftJoin(guidanceModules, eq(guidanceArticles.moduleId, guidanceModules.id))
      .leftJoin(guidanceCategories, eq(guidanceArticles.categoryId, guidanceCategories.id))
      .where(and(...conditions))
      .limit(1);

    if (!row) return null;

    const a = row.article;
    const [favRow] = await db
      .select({ id: guidanceFavorites.id })
      .from(guidanceFavorites)
      .where(and(eq(guidanceFavorites.userId, userId), eq(guidanceFavorites.articleId, a.id)))
      .limit(1);

    const userIds = [a.authorUserId, a.reviewerUserId, a.publishedByUserId].filter(
      (id): id is string => Boolean(id),
    );
    const userRows =
      userIds.length > 0
        ? await db
            .select({ id: users.id, fullName: users.fullName })
            .from(users)
            .where(inArray(users.id, userIds))
        : [];
    const userMap = new Map(userRows.map((u) => [u.id, u.fullName]));

    const siblingRows = await db
      .select({ id: guidanceArticles.id, slug: guidanceArticles.slug, title: guidanceArticles.title })
      .from(guidanceArticles)
      .where(and(eq(guidanceArticles.status, 'published'), isNull(guidanceArticles.deletedAt)))
      .orderBy(asc(guidanceArticles.articleType), asc(guidanceArticles.title));

    const idx = siblingRows.findIndex((s) => s.id === a.id);
    const prev = idx > 0 ? siblingRows[idx - 1] : null;
    const next = idx >= 0 && idx < siblingRows.length - 1 ? siblingRows[idx + 1] : null;

    const relatedRows = a.moduleId
      ? await db
          .select({
            id: guidanceArticles.id,
            slug: guidanceArticles.slug,
            title: guidanceArticles.title,
            articleType: guidanceArticles.articleType,
            moduleName: guidanceModules.name,
          })
          .from(guidanceArticles)
          .leftJoin(guidanceModules, eq(guidanceArticles.moduleId, guidanceModules.id))
          .where(
            and(
              eq(guidanceArticles.moduleId, a.moduleId),
              eq(guidanceArticles.status, 'published'),
              isNull(guidanceArticles.deletedAt),
              sql`${guidanceArticles.id} <> ${a.id}`,
            ),
          )
          .limit(5)
      : [];

    const linkedFieldsRows = a.moduleId
      ? await db
          .select({
            id: guidanceFields.id,
            fieldName: guidanceFields.fieldName,
            displayLabel: guidanceFields.displayLabel,
            formName: guidanceFields.formName,
            isRequired: guidanceFields.isRequired,
          })
          .from(guidanceFields)
          .where(and(eq(guidanceFields.moduleId, a.moduleId), eq(guidanceFields.status, 'published')))
          .orderBy(desc(guidanceFields.isRequired), asc(guidanceFields.displayLabel))
          .limit(10)
      : [];

    return {
      id: a.id,
      slug: a.slug,
      title: a.title,
      summary: a.summary,
      articleType: a.articleType,
      moduleId: a.moduleId ?? null,
      moduleSlug: row.moduleSlug ?? null,
      moduleName: row.moduleName ?? null,
      categoryId: a.categoryId ?? null,
      categoryName: row.categoryName ?? null,
      status: a.status,
      verificationStatus: a.verificationStatus,
      searchTags: a.searchTagsJson ?? [],
      visibleRoleCodes: a.visibleRoleCodesJson ?? [],
      requiredPermissionCode: a.requiredPermissionCode ?? null,
      estimatedReadMinutes: a.estimatedReadMinutes,
      isQuickStart: a.isQuickStart,
      isPopular: a.isPopular,
      isSystemGuide: a.isSystemGuide,
      currentVersion: a.currentVersion,
      viewCount: a.viewCount,
      helpfulCount: a.helpfulCount,
      notHelpfulCount: a.notHelpfulCount,
      isFavorited: Boolean(favRow),
      publishedAt: a.publishedAt ? a.publishedAt.toISOString() : null,
      updatedAt: a.updatedAt.toISOString(),
      contentBlocks: a.contentBlocksJson ?? [],
      relatedArticleSlugs: a.relatedArticleSlugsJson ?? [],
      sourceReferences: a.sourceReferencesJson ?? [],
      coverMediaAssetId: a.coverMediaAssetId ?? null,
      authorName: a.authorUserId ? (userMap.get(a.authorUserId) ?? null) : null,
      reviewerName: a.reviewerUserId ? (userMap.get(a.reviewerUserId) ?? null) : null,
      publishedByName: a.publishedByUserId ? (userMap.get(a.publishedByUserId) ?? null) : null,
      previousArticle: prev ? { slug: prev.slug, title: prev.title } : null,
      nextArticle: next ? { slug: next.slug, title: next.title } : null,
      relatedArticles: relatedRows.map((r) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        articleType: r.articleType,
        moduleName: r.moduleName ?? null,
      })),
      linkedFields: linkedFieldsRows,
    };
  },

  async recordArticleView(articleId: string, userId: string): Promise<void> {
    const db = getDb();
    const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
    const [recentView] = await db
      .select({ id: guidanceViews.id })
      .from(guidanceViews)
      .where(
        and(
          eq(guidanceViews.articleId, articleId),
          eq(guidanceViews.userId, userId),
          sql`${guidanceViews.viewedAt} >= ${twoMinutesAgo}`,
        ),
      )
      .limit(1);

    if (recentView) return;

    await db.insert(guidanceViews).values({ articleId, userId });
    await db
      .update(guidanceArticles)
      .set({ viewCount: sql`${guidanceArticles.viewCount} + 1` })
      .where(eq(guidanceArticles.id, articleId));
  },

  async toggleFavorite(articleId: string, userId: string): Promise<{ isFavorited: boolean }> {
    const db = getDb();
    const [existing] = await db
      .select({ id: guidanceFavorites.id })
      .from(guidanceFavorites)
      .where(and(eq(guidanceFavorites.articleId, articleId), eq(guidanceFavorites.userId, userId)))
      .limit(1);

    if (existing) {
      await db.delete(guidanceFavorites).where(eq(guidanceFavorites.id, existing.id));
      return { isFavorited: false };
    }

    await db.insert(guidanceFavorites).values({ articleId, userId });
    return { isFavorited: true };
  },

  async recordFeedback(input: {
    userId: string;
    targetType: 'article' | 'faq' | 'field';
    targetId: string;
    isHelpful: boolean;
    comment?: string;
  }): Promise<{ helpfulCount: number; notHelpfulCount: number }> {
    const db = getDb();
    await db.insert(guidanceFeedback).values({
      userId: input.userId,
      targetType: input.targetType,
      targetId: input.targetId,
      isHelpful: input.isHelpful,
      comment: input.comment ?? null,
    });

    if (input.targetType === 'article') {
      const [updated] = await db
        .update(guidanceArticles)
        .set(
          input.isHelpful
            ? { helpfulCount: sql`${guidanceArticles.helpfulCount} + 1` }
            : { notHelpfulCount: sql`${guidanceArticles.notHelpfulCount} + 1` },
        )
        .where(eq(guidanceArticles.id, input.targetId))
        .returning({
          helpfulCount: guidanceArticles.helpfulCount,
          notHelpfulCount: guidanceArticles.notHelpfulCount,
        });
      return updated ?? { helpfulCount: 0, notHelpfulCount: 0 };
    }

    if (input.targetType === 'faq') {
      const [updated] = await db
        .update(guidanceFaqs)
        .set(
          input.isHelpful
            ? { helpfulCount: sql`${guidanceFaqs.helpfulCount} + 1` }
            : { notHelpfulCount: sql`${guidanceFaqs.notHelpfulCount} + 1` },
        )
        .where(eq(guidanceFaqs.id, input.targetId))
        .returning({
          helpfulCount: guidanceFaqs.helpfulCount,
          notHelpfulCount: guidanceFaqs.notHelpfulCount,
        });
      return updated ?? { helpfulCount: 0, notHelpfulCount: 0 };
    }

    return { helpfulCount: 0, notHelpfulCount: 0 };
  },

  async listFields(
    query: Partial<ListGuidanceFieldsQuery> & { includeDrafts?: boolean },
  ): Promise<{ items: GuidanceFieldItem[]; total: number }> {
    const db = getDb();
    const conditions = [];
    if (!query.includeDrafts) {
      conditions.push(eq(guidanceFields.status, 'published'));
    }
    if (query.fieldType) {
      conditions.push(eq(guidanceFields.fieldType, query.fieldType));
    }
    if (query.pageName) {
      conditions.push(ilike(guidanceFields.pageName, `%${query.pageName}%`));
    }
    if (query.isRequired === 'true' || query.isRequired === 'false') {
      conditions.push(eq(guidanceFields.isRequired, query.isRequired === 'true'));
    }
    if (query.isAutoGenerated === 'true' || query.isAutoGenerated === 'false') {
      conditions.push(eq(guidanceFields.isAutoGenerated, query.isAutoGenerated === 'true'));
    }
    if (query.isEditable === 'true' || query.isEditable === 'false') {
      conditions.push(eq(guidanceFields.isEditable, query.isEditable === 'true'));
    }
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceFields.fieldName, p),
          ilike(guidanceFields.displayLabel, p),
          ilike(guidanceFields.purpose, p),
          ilike(guidanceFields.formName, p),
          ilike(guidanceFields.dbTableName, p),
        )!,
      );
    }

    const rows = await db
      .select({
        field: guidanceFields,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceFields)
      .innerJoin(guidanceModules, eq(guidanceFields.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(guidanceModules.displayOrder), asc(guidanceFields.formName), desc(guidanceFields.isRequired));

    const filtered = query.moduleSlug
      ? rows.filter((r) => r.moduleSlug === query.moduleSlug)
      : rows;

    const total = filtered.length;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    const sliced = filtered.slice((page - 1) * pageSize, page * pageSize);

    return {
      total,
      items: sliced.map((r) => ({
        id: r.field.id,
        moduleId: r.field.moduleId,
        moduleSlug: r.moduleSlug,
        moduleName: r.moduleName,
        pageName: r.field.pageName,
        formName: r.field.formName,
        fieldName: r.field.fieldName,
        displayLabel: r.field.displayLabel,
        fieldType: r.field.fieldType as GuidanceFieldItem['fieldType'],
        isRequired: r.field.isRequired,
        isAutoGenerated: r.field.isAutoGenerated,
        isEditable: r.field.isEditable,
        editableRoles: r.field.editableRolesJson ?? [],
        purpose: r.field.purpose,
        whyExists: r.field.whyExists,
        howToEnter: r.field.howToEnter,
        validFormat: r.field.validFormat ?? null,
        exampleValue: r.field.exampleValue ?? null,
        defaultValue: r.field.defaultValue ?? null,
        validationRulesText: r.field.validationRulesText ?? null,
        dbColumnName: r.field.dbColumnName ?? null,
        dbTableName: r.field.dbTableName ?? null,
        dataSourceDescription: r.field.dataSourceDescription ?? null,
        fieldDependenciesText: r.field.fieldDependenciesText ?? null,
        crossModuleImpactText: r.field.crossModuleImpactText ?? null,
        commonMistakesText: r.field.commonMistakesText ?? null,
        relatedFieldIds: r.field.relatedFieldIdsJson ?? [],
        verificationStatus: r.field.verificationStatus,
        sourceRef: r.field.sourceRef ?? null,
        status: r.field.status,
        updatedAt: r.field.updatedAt.toISOString(),
      })),
    };
  },

  async findFieldById(id: string): Promise<GuidanceFieldItem | null> {
    const db = getDb();
    const [r] = await db
      .select({
        field: guidanceFields,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceFields)
      .innerJoin(guidanceModules, eq(guidanceFields.moduleId, guidanceModules.id))
      .where(eq(guidanceFields.id, id))
      .limit(1);

    if (!r) return null;
    return {
      id: r.field.id,
      moduleId: r.field.moduleId,
      moduleSlug: r.moduleSlug,
      moduleName: r.moduleName,
      pageName: r.field.pageName,
      formName: r.field.formName,
      fieldName: r.field.fieldName,
      displayLabel: r.field.displayLabel,
      fieldType: r.field.fieldType as GuidanceFieldItem['fieldType'],
      isRequired: r.field.isRequired,
      isAutoGenerated: r.field.isAutoGenerated,
      isEditable: r.field.isEditable,
      editableRoles: r.field.editableRolesJson ?? [],
      purpose: r.field.purpose,
      whyExists: r.field.whyExists,
      howToEnter: r.field.howToEnter,
      validFormat: r.field.validFormat ?? null,
      exampleValue: r.field.exampleValue ?? null,
      defaultValue: r.field.defaultValue ?? null,
      validationRulesText: r.field.validationRulesText ?? null,
      dbColumnName: r.field.dbColumnName ?? null,
      dbTableName: r.field.dbTableName ?? null,
      dataSourceDescription: r.field.dataSourceDescription ?? null,
      fieldDependenciesText: r.field.fieldDependenciesText ?? null,
      crossModuleImpactText: r.field.crossModuleImpactText ?? null,
      commonMistakesText: r.field.commonMistakesText ?? null,
      relatedFieldIds: r.field.relatedFieldIdsJson ?? [],
      verificationStatus: r.field.verificationStatus,
      sourceRef: r.field.sourceRef ?? null,
      status: r.field.status,
      updatedAt: r.field.updatedAt.toISOString(),
    };
  },

  async listFeatures(
    query: Partial<ListGuidanceFeaturesQuery> & { includeDrafts?: boolean },
  ): Promise<{ items: GuidanceFeatureItem[]; total: number }> {
    const db = getDb();
    const conditions = [];
    if (!query.includeDrafts) conditions.push(eq(guidanceFeatures.status, 'published'));
    if (query.implementationStatus) {
      conditions.push(eq(guidanceFeatures.implementationStatus, query.implementationStatus));
    }
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceFeatures.name, p),
          ilike(guidanceFeatures.purpose, p),
          ilike(guidanceFeatures.featureCode, p),
          ilike(guidanceFeatures.apiEndpoint, p),
        )!,
      );
    }

    const rows = await db
      .select({
        feat: guidanceFeatures,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceFeatures)
      .innerJoin(guidanceModules, eq(guidanceFeatures.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(guidanceModules.displayOrder), asc(guidanceFeatures.name));

    const filtered = query.moduleSlug
      ? rows.filter((r) => r.moduleSlug === query.moduleSlug)
      : rows;
    const total = filtered.length;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    return {
      total,
      items: filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
        id: r.feat.id,
        moduleId: r.feat.moduleId,
        moduleSlug: r.moduleSlug,
        moduleName: r.moduleName,
        featureCode: r.feat.featureCode,
        name: r.feat.name,
        purpose: r.feat.purpose,
        businessUseCase: r.feat.businessUseCase,
        howToUseSteps: r.feat.howToUseStepsJson ?? [],
        requiredPermissions: r.feat.requiredPermissionsJson ?? [],
        inputParametersText: r.feat.inputParametersText ?? null,
        outputResultText: r.feat.outputResultText ?? null,
        apiEndpoint: r.feat.apiEndpoint ?? null,
        serviceFunction: r.feat.serviceFunction ?? null,
        frontendComponent: r.feat.frontendComponent ?? null,
        dbOperationsText: r.feat.dbOperationsText ?? null,
        validationRulesText: r.feat.validationRulesText ?? null,
        errorScenariosText: r.feat.errorScenariosText ?? null,
        crossModuleEffectsText: r.feat.crossModuleEffectsText ?? null,
        implementationStatus: r.feat.implementationStatus,
        sourceRef: r.feat.sourceRef ?? null,
        status: r.feat.status,
        updatedAt: r.feat.updatedAt.toISOString(),
      })),
    };
  },

  async listWorkflows(
    query: Partial<ListGuidanceWorkflowsQuery> & { includeDrafts?: boolean },
  ): Promise<{ items: GuidanceWorkflowItem[]; total: number }> {
    const db = getDb();
    const conditions = [];
    if (!query.includeDrafts) conditions.push(eq(guidanceWorkflows.status, 'published'));
    if (query.implementationStatus) {
      conditions.push(eq(guidanceWorkflows.implementationStatus, query.implementationStatus));
    }
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceWorkflows.name, p),
          ilike(guidanceWorkflows.summary, p),
          ilike(guidanceWorkflows.workflowCode, p),
        )!,
      );
    }

    const rows = await db
      .select({
        wf: guidanceWorkflows,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceWorkflows)
      .innerJoin(guidanceModules, eq(guidanceWorkflows.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(guidanceModules.displayOrder), asc(guidanceWorkflows.name));

    const filtered = query.moduleSlug
      ? rows.filter((r) => r.moduleSlug === query.moduleSlug)
      : rows;
    const total = filtered.length;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    return {
      total,
      items: filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
        id: r.wf.id,
        moduleId: r.wf.moduleId,
        moduleSlug: r.moduleSlug,
        moduleName: r.moduleName,
        workflowCode: r.wf.workflowCode,
        name: r.wf.name,
        summary: r.wf.summary,
        triggerEvent: r.wf.triggerEvent,
        steps: r.wf.stepsJson ?? [],
        businessRules: r.wf.businessRulesJson ?? [],
        commonMistakes: r.wf.commonMistakesJson ?? [],
        implementationStatus: r.wf.implementationStatus,
        sourceRef: r.wf.sourceRef ?? null,
        status: r.wf.status,
        updatedAt: r.wf.updatedAt.toISOString(),
      })),
    };
  },

  async listRelationships(moduleSlug?: string): Promise<GuidanceModuleRelationshipItem[]> {
    const db = getDb();
    const allModules = await db.select().from(guidanceModules);
    const modMap = new Map(allModules.map((m) => [m.id, m]));

    const rows = await db
      .select()
      .from(guidanceModuleRelationships)
      .orderBy(desc(guidanceModuleRelationships.isMandatory), asc(guidanceModuleRelationships.relationshipLabel));

    return rows
      .map((r) => {
        const src = modMap.get(r.sourceModuleId);
        const tgt = modMap.get(r.targetModuleId);
        if (!src || !tgt) return null;
        return {
          id: r.id,
          sourceModuleId: r.sourceModuleId,
          sourceModuleSlug: src.slug,
          sourceModuleName: src.name,
          targetModuleId: r.targetModuleId,
          targetModuleSlug: tgt.slug,
          targetModuleName: tgt.name,
          relationshipLabel: r.relationshipLabel,
          purpose: r.purpose,
          dataTransferred: r.dataTransferred,
          dbRelationshipRef: r.dbRelationshipRef ?? null,
          apiOrServiceRef: r.apiOrServiceRef ?? null,
          triggerAction: r.triggerAction ?? null,
          direction: r.direction,
          isMandatory: r.isMandatory,
          verificationStatus: r.verificationStatus,
        };
      })
      .filter((x): x is GuidanceModuleRelationshipItem => x !== null)
      .filter((x) =>
        moduleSlug ? x.sourceModuleSlug === moduleSlug || x.targetModuleSlug === moduleSlug : true,
      );
  },

  async listImpactRules(
    query: Partial<ListGuidanceImpactQuery>,
  ): Promise<{ items: GuidanceImpactRuleItem[]; total: number }> {
    const db = getDb();
    const conditions = [];
    if (query.operationType) conditions.push(eq(guidanceImpactRules.operationType, query.operationType));
    if (query.overallImpactLevel) {
      conditions.push(eq(guidanceImpactRules.overallImpactLevel, query.overallImpactLevel));
    }
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceImpactRules.operationTitle, p),
          ilike(guidanceImpactRules.currentModuleChanges, p),
          ilike(guidanceImpactRules.historicalRecordBehavior, p),
        )!,
      );
    }

    const rows = await db
      .select({
        imp: guidanceImpactRules,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceImpactRules)
      .innerJoin(guidanceModules, eq(guidanceImpactRules.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(guidanceModules.displayOrder), asc(guidanceImpactRules.operationType));

    const filtered = query.moduleSlug
      ? rows.filter((r) => r.moduleSlug === query.moduleSlug)
      : rows;
    const total = filtered.length;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;

    return {
      total,
      items: filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
        id: r.imp.id,
        moduleId: r.imp.moduleId,
        moduleSlug: r.moduleSlug,
        moduleName: r.moduleName,
        operationType: r.imp.operationType as GuidanceImpactRuleItem['operationType'],
        operationTitle: r.imp.operationTitle,
        currentModuleChanges: r.imp.currentModuleChanges,
        affectedDbTables: r.imp.affectedDbTablesJson ?? [],
        affectedModules: r.imp.affectedModulesJson ?? [],
        triggeredNotificationsText: r.imp.triggeredNotificationsText ?? null,
        affectedReportsMetricsText: r.imp.affectedReportsMetricsText ?? null,
        requiredPermissions: r.imp.requiredPermissionsJson ?? [],
        historicalRecordBehavior: r.imp.historicalRecordBehavior,
        restrictionsText: r.imp.restrictionsText ?? null,
        isReversible: r.imp.isReversible,
        reversalInstructions: r.imp.reversalInstructions ?? null,
        failureHandlingText: r.imp.failureHandlingText ?? null,
        overallImpactLevel: r.imp.overallImpactLevel,
        sourceRef: r.imp.sourceRef ?? null,
        verificationStatus: r.imp.verificationStatus,
        updatedAt: r.imp.updatedAt.toISOString(),
      })),
    };
  },

  async listFaqs(
    query: Partial<ListGuidanceFaqsQuery> & { includeDrafts?: boolean },
  ): Promise<GuidanceFaqItem[]> {
    const db = getDb();
    const conditions = [];
    if (!query.includeDrafts) conditions.push(eq(guidanceFaqs.status, 'published'));
    if (query.entryKind) conditions.push(eq(guidanceFaqs.entryKind, query.entryKind));
    if (query.category) conditions.push(ilike(guidanceFaqs.category, query.category));
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceFaqs.questionOrProblem, p),
          ilike(guidanceFaqs.answerOrResolution, p),
          ilike(guidanceFaqs.searchKeywords, p),
        )!,
      );
    }

    const rows = await db
      .select({
        faq: guidanceFaqs,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceFaqs)
      .leftJoin(guidanceModules, eq(guidanceFaqs.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(guidanceFaqs.helpfulCount), asc(guidanceFaqs.category), asc(guidanceFaqs.questionOrProblem));

    return rows
      .filter((r) => (query.moduleSlug ? r.moduleSlug === query.moduleSlug : true))
      .map((r) => ({
        id: r.faq.id,
        moduleId: r.faq.moduleId ?? null,
        moduleSlug: r.moduleSlug ?? null,
        moduleName: r.moduleName ?? null,
        entryKind: r.faq.entryKind as GuidanceFaqItem['entryKind'],
        category: r.faq.category,
        questionOrProblem: r.faq.questionOrProblem,
        answerOrResolution: r.faq.answerOrResolution,
        possibleReason: r.faq.possibleReason ?? null,
        resolutionSteps: r.faq.resolutionStepsJson ?? [],
        requiredPermissionCode: r.faq.requiredPermissionCode ?? null,
        escalationRole: r.faq.escalationRole ?? null,
        relatedFeatureName: r.faq.relatedFeatureName ?? null,
        searchKeywords: r.faq.searchKeywords ?? null,
        helpfulCount: r.faq.helpfulCount,
        notHelpfulCount: r.faq.notHelpfulCount,
        status: r.faq.status,
        visibleRoleCodes: r.faq.visibleRoleCodesJson ?? [],
        updatedAt: r.faq.updatedAt.toISOString(),
      }));
  },

  async listGlossary(
    query: Partial<ListGuidanceGlossaryQuery> & { includeDrafts?: boolean },
  ): Promise<{ items: GuidanceGlossaryItem[]; total: number }> {
    const db = getDb();
    const conditions = [];
    if (!query.includeDrafts) conditions.push(eq(guidanceGlossary.status, 'published'));
    if (query.letter) conditions.push(ilike(guidanceGlossary.term, `${query.letter}%`));
    if (query.search) {
      const p = `%${query.search}%`;
      conditions.push(
        or(
          ilike(guidanceGlossary.term, p),
          ilike(guidanceGlossary.gujaratiTerm, p),
          ilike(guidanceGlossary.shortDefinition, p),
          ilike(guidanceGlossary.gujaratiExplanation, p),
          ilike(guidanceGlossary.businessMeaning, p),
        )!,
      );
    }

    const rows = await db
      .select({
        term: guidanceGlossary,
        moduleSlug: guidanceModules.slug,
        moduleName: guidanceModules.name,
      })
      .from(guidanceGlossary)
      .leftJoin(guidanceModules, eq(guidanceGlossary.moduleId, guidanceModules.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(guidanceGlossary.term));

    const filtered = query.moduleSlug
      ? rows.filter((r) => r.moduleSlug === query.moduleSlug)
      : rows;
    const total = filtered.length;
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;

    return {
      total,
      items: filtered.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
        id: r.term.id,
        term: r.term.term,
        gujaratiTerm: r.term.gujaratiTerm ?? null,
        shortDefinition: r.term.shortDefinition,
        gujaratiExplanation: r.term.gujaratiExplanation ?? null,
        businessMeaning: r.term.businessMeaning,
        moduleId: r.term.moduleId ?? null,
        moduleSlug: r.moduleSlug ?? null,
        moduleName: r.moduleName ?? null,
        exampleUsage: r.term.exampleUsage ?? null,
        relatedTerms: r.term.relatedTermsJson ?? [],
        status: r.term.status,
        updatedAt: r.term.updatedAt.toISOString(),
      })),
    };
  },

  async listActiveAnnouncements(): Promise<GuidanceAnnouncementItem[]> {
    const db = getDb();
    const now = new Date();
    const rows = await db
      .select({
        ann: guidanceAnnouncements,
        articleSlug: guidanceArticles.slug,
      })
      .from(guidanceAnnouncements)
      .leftJoin(guidanceArticles, eq(guidanceAnnouncements.relatedArticleId, guidanceArticles.id))
      .where(
        and(
          eq(guidanceAnnouncements.isActive, true),
          or(isNull(guidanceAnnouncements.startsAt), sql`${guidanceAnnouncements.startsAt} <= ${now}`),
          or(isNull(guidanceAnnouncements.endsAt), sql`${guidanceAnnouncements.endsAt} >= ${now}`),
        ),
      )
      .orderBy(desc(guidanceAnnouncements.updatedAt))
      .limit(10);

    return rows.map((r) => ({
      id: r.ann.id,
      title: r.ann.title,
      message: r.ann.message,
      severity: r.ann.severity as GuidanceAnnouncementItem['severity'],
      targetRoleCodes: r.ann.targetRoleCodesJson ?? [],
      relatedArticleId: r.ann.relatedArticleId ?? null,
      relatedArticleSlug: r.articleSlug ?? null,
      startsAt: r.ann.startsAt ? r.ann.startsAt.toISOString() : null,
      endsAt: r.ann.endsAt ? r.ann.endsAt.toISOString() : null,
      isActive: r.ann.isActive,
      updatedAt: r.ann.updatedAt.toISOString(),
    }));
  },

  async listArticleVersions(articleId: string): Promise<GuidanceArticleVersionItem[]> {
    const db = getDb();
    const rows = await db
      .select()
      .from(guidanceArticleVersions)
      .where(eq(guidanceArticleVersions.articleId, articleId))
      .orderBy(desc(guidanceArticleVersions.versionNumber));

    const uIds = rows
      .flatMap((r) => [r.authorUserId, r.reviewerUserId])
      .filter((id): id is string => Boolean(id));
    const uRows =
      uIds.length > 0
        ? await db.select({ id: users.id, fullName: users.fullName }).from(users).where(inArray(users.id, uIds))
        : [];
    const uMap = new Map(uRows.map((u) => [u.id, u.fullName]));

    return rows.map((r) => ({
      id: r.id,
      articleId: r.articleId,
      versionNumber: r.versionNumber,
      title: r.title,
      summary: r.summary,
      contentBlocks: r.contentBlocksJson ?? [],
      statusAtSnapshot: r.statusAtSnapshot,
      changeNote: r.changeNote ?? null,
      authorName: r.authorUserId ? (uMap.get(r.authorUserId) ?? null) : null,
      reviewerName: r.reviewerUserId ? (uMap.get(r.reviewerUserId) ?? null) : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async getSettings(): Promise<GuidanceSettingsConfig> {
    const db = getDb();
    const [row] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, 'guidance_settings'))
      .limit(1);

    if (!row || typeof row.value !== 'object' || !row.value) {
      return DEFAULT_GUIDANCE_SETTINGS;
    }

    return {
      ...DEFAULT_GUIDANCE_SETTINGS,
      ...(row.value as Partial<GuidanceSettingsConfig>),
    };
  },

  async upsertSettings(input: GuidanceSettingsConfig, actorUserId: string): Promise<GuidanceSettingsConfig> {
    const db = getDb();
    await db
      .insert(systemSettings)
      .values({
        key: 'guidance_settings',
        value: input,
        description: 'Guidance & Knowledge Center display, review workflow & localization configuration',
        isPublic: false,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: {
          value: input,
          updatedBy: actorUserId,
          updatedAt: new Date(),
        },
      });
    return this.getSettings();
  },

  async searchAllEntities(params: {
    q: string;
    type: string;
    moduleSlug?: string;
    visibleArticles: GuidanceArticleSummary[];
    visibleFaqs: GuidanceFaqItem[];
  }): Promise<GuidanceSearchResultItem[]> {
    const qLower = params.q.toLowerCase();
    const results: GuidanceSearchResultItem[] = [];

    if (params.type === 'all' || params.type === 'module') {
      const mods = await this.listModules();
      for (const m of mods) {
        if (params.moduleSlug && m.slug !== params.moduleSlug) continue;
        if (
          m.name.toLowerCase().includes(qLower) ||
          m.summary.toLowerCase().includes(qLower) ||
          m.whyDeveloped.toLowerCase().includes(qLower)
        ) {
          results.push({
            entityType: 'module',
            id: m.id,
            title: m.name,
            subtitle: 'ERP Module Guide',
            snippet: m.summary,
            moduleSlug: m.slug,
            moduleName: m.name,
            routePath: `/guidance/guides/guide-${m.slug}`,
            verificationStatus: m.implementationStatus,
          });
        }
      }
    }

    if (params.type === 'all' || params.type === 'article') {
      for (const a of params.visibleArticles) {
        if (params.moduleSlug && a.moduleSlug !== params.moduleSlug) continue;
        if (
          a.title.toLowerCase().includes(qLower) ||
          a.summary.toLowerCase().includes(qLower) ||
          a.searchTags.some((t) => t.toLowerCase().includes(qLower))
        ) {
          results.push({
            entityType: 'article',
            id: a.id,
            title: a.title,
            subtitle: a.moduleName ? `${a.moduleName} · ${a.articleType}` : a.articleType,
            snippet: a.summary,
            moduleSlug: a.moduleSlug,
            moduleName: a.moduleName,
            routePath: `/guidance/guides/${a.slug}`,
            verificationStatus: a.verificationStatus,
          });
        }
      }
    }

    if (params.type === 'all' || params.type === 'field') {
      const { items } = await this.listFields({
        search: params.q,
        moduleSlug: params.moduleSlug,
        page: 1,
        pageSize: 30,
      });
      for (const f of items) {
        results.push({
          entityType: 'field',
          id: f.id,
          title: `${f.displayLabel} (${f.fieldName})`,
          subtitle: `${f.moduleName} · ${f.formName}`,
          snippet: f.purpose,
          moduleSlug: f.moduleSlug,
          moduleName: f.moduleName,
          routePath: `/guidance/fields?search=${encodeURIComponent(f.fieldName)}`,
          verificationStatus: f.verificationStatus,
        });
      }
    }

    if (params.type === 'all' || params.type === 'feature') {
      const { items } = await this.listFeatures({
        search: params.q,
        moduleSlug: params.moduleSlug,
        page: 1,
        pageSize: 20,
      });
      for (const ft of items) {
        results.push({
          entityType: 'feature',
          id: ft.id,
          title: ft.name,
          subtitle: `${ft.moduleName} · ${ft.featureCode}`,
          snippet: ft.purpose,
          moduleSlug: ft.moduleSlug,
          moduleName: ft.moduleName,
          routePath: `/guidance/features?search=${encodeURIComponent(ft.featureCode)}`,
          verificationStatus: ft.implementationStatus,
        });
      }
    }

    if (params.type === 'all' || params.type === 'workflow') {
      const { items } = await this.listWorkflows({
        search: params.q,
        moduleSlug: params.moduleSlug,
        page: 1,
        pageSize: 20,
      });
      for (const wf of items) {
        results.push({
          entityType: 'workflow',
          id: wf.id,
          title: wf.name,
          subtitle: `${wf.moduleName} · Workflow`,
          snippet: wf.summary,
          moduleSlug: wf.moduleSlug,
          moduleName: wf.moduleName,
          routePath: `/guidance/workflows?search=${encodeURIComponent(wf.workflowCode)}`,
          verificationStatus: wf.implementationStatus,
        });
      }
    }

    if (params.type === 'all' || params.type === 'faq' || params.type === 'troubleshooting') {
      for (const f of params.visibleFaqs) {
        if (params.moduleSlug && f.moduleSlug !== params.moduleSlug) continue;
        if (params.type === 'faq' && f.entryKind !== 'faq') continue;
        if (params.type === 'troubleshooting' && f.entryKind !== 'troubleshooting') continue;
        if (
          f.questionOrProblem.toLowerCase().includes(qLower) ||
          f.answerOrResolution.toLowerCase().includes(qLower) ||
          (f.searchKeywords ?? '').toLowerCase().includes(qLower)
        ) {
          results.push({
            entityType: f.entryKind === 'troubleshooting' ? 'troubleshooting' : 'faq',
            id: f.id,
            title: f.questionOrProblem,
            subtitle: `${f.moduleName ?? 'General'} · ${f.category}`,
            snippet: f.answerOrResolution,
            moduleSlug: f.moduleSlug,
            moduleName: f.moduleName,
            routePath:
              f.entryKind === 'troubleshooting'
                ? `/guidance/troubleshooting?search=${encodeURIComponent(params.q)}`
                : `/guidance/faqs?search=${encodeURIComponent(params.q)}`,
          });
        }
      }
    }

    if (params.type === 'all' || params.type === 'glossary') {
      const { items } = await this.listGlossary({
        search: params.q,
        moduleSlug: params.moduleSlug,
        page: 1,
        pageSize: 20,
      });
      for (const g of items) {
        results.push({
          entityType: 'glossary',
          id: g.id,
          title: g.gujaratiTerm ? `${g.term} — ${g.gujaratiTerm}` : g.term,
          subtitle: `${g.moduleName ?? 'ERP Glossary'} · EN / GU`,
          snippet: g.shortDefinition,
          moduleSlug: g.moduleSlug,
          moduleName: g.moduleName,
          routePath: `/guidance/glossary?search=${encodeURIComponent(g.term)}`,
        });
      }
    }

    return results;
  },
};
