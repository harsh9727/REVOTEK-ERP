import type {
  GuidanceArticleDetail,
  GuidanceArticleSummary,
  GuidanceConnectionsGraphResponse,
  GuidanceDashboardSummary,
  GuidanceModuleDetailResponse,
  GuidanceSearchResultItem,
  ListGuidanceArticlesQuery,
  ListGuidanceFaqsQuery,
  ListGuidanceFeaturesQuery,
  ListGuidanceFieldsQuery,
  ListGuidanceGlossaryQuery,
  ListGuidanceImpactQuery,
  ListGuidanceWorkflowsQuery,
} from '@revotek/shared';
import { ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import type { AuthContext } from '../auth/auth.context.js';
import { guidanceRepository } from './guidance.repository.js';
import {
  isAnnouncementVisible,
  isGuidanceItemVisible,
  isGuidanceManager,
} from './guidance.scope.js';
import { syncGuidanceKnowledgeCatalog } from './guidance-seed.helper.js';

export const guidanceService = {
  async ensureCatalogReady(): Promise<void> {
    await syncGuidanceKnowledgeCatalog(false);
  },

  async getDashboard(auth: AuthContext): Promise<GuidanceDashboardSummary> {
    await this.ensureCatalogReady();
    const [
      modules,
      publishedArticlesAll,
      fieldsRes,
      featuresRes,
      workflowsRes,
      relationships,
      faqsAll,
      glossaryRes,
      announcementsAll,
    ] = await Promise.all([
      guidanceRepository.listModules(),
      guidanceRepository.listArticles({ userId: auth.user.id, includeDrafts: false }),
      guidanceRepository.listFields({ page: 1, pageSize: 500 }),
      guidanceRepository.listFeatures({ page: 1, pageSize: 500 }),
      guidanceRepository.listWorkflows({ page: 1, pageSize: 500 }),
      guidanceRepository.listRelationships(),
      guidanceRepository.listFaqs({ includeDrafts: false }),
      guidanceRepository.listGlossary({ page: 1, pageSize: 500 }),
      guidanceRepository.listActiveAnnouncements(),
    ]);

    const visibleArticles = publishedArticlesAll.filter((a) =>
      isGuidanceItemVisible(auth, a, false),
    );
    const visibleFaqs = faqsAll.filter((f) => isGuidanceItemVisible(auth, f, false));
    const visibleAnnouncements = announcementsAll.filter((an) =>
      isAnnouncementVisible(auth, an.targetRoleCodes),
    );

    return {
      counts: {
        totalModules: modules.length,
        publishedArticles: visibleArticles.length,
        totalFields: fieldsRes.total,
        totalFeatures: featuresRes.total,
        totalWorkflows: workflowsRes.total,
        totalRelationships: relationships.length,
        totalFaqs: visibleFaqs.length,
        totalGlossaryTerms: glossaryRes.total,
      },
      announcements: visibleAnnouncements,
      modules,
      quickStarts: visibleArticles.filter((a) => a.isQuickStart).slice(0, 6),
      recentlyUpdated: visibleArticles.slice(0, 8),
      popularArticles: [...visibleArticles]
        .sort((a, b) => (b.viewCount - a.viewCount) || Number(b.isPopular) - Number(a.isPopular))
        .slice(0, 8),
      favoriteArticles: visibleArticles.filter((a) => a.isFavorited).slice(0, 8),
      topFaqs: visibleFaqs.slice(0, 6),
      roleRecommendations: [
        {
          roleCode: 'ceo_super_admin',
          label: 'CEO / Executive',
          recommendedSlugs: ['guide-dashboard', 'guide-finance', 'guide-reports', 'guide-administration'],
        },
        {
          roleCode: 'service_manager',
          label: 'Service / AMC Manager',
          recommendedSlugs: ['guide-amc', 'tutorial-create-amc-contract', 'guide-tasks', 'tutorial-register-complaint'],
        },
        {
          roleCode: 'technician',
          label: 'Field Technician',
          recommendedSlugs: ['tutorial-create-assign-task', 'tutorial-mark-attendance', 'tutorial-apply-approve-leave'],
        },
        {
          roleCode: 'hr_manager',
          label: 'HR Team',
          recommendedSlugs: ['guide-hr', 'tutorial-create-employee', 'tutorial-apply-approve-leave', 'guide-payroll'],
        },
        {
          roleCode: 'finance_manager',
          label: 'Finance & Accounts',
          recommendedSlugs: ['guide-finance', 'tutorial-customer-payment', 'tutorial-monthly-payroll-run', 'guide-purchases'],
        },
      ],
    };
  },

  async listModules() {
    await this.ensureCatalogReady();
    return guidanceRepository.listModules();
  },

  async getModuleDetail(slug: string, auth: AuthContext): Promise<GuidanceModuleDetailResponse> {
    await this.ensureCatalogReady();
    const mod = await guidanceRepository.findModuleBySlug(slug);
    if (!mod) throw new NotFoundError(`Guidance module "${slug}" not found`);

    const [articlesAll, fieldsRes, featuresRes, workflowsRes, allRels, impactsRes, faqsAll] =
      await Promise.all([
        guidanceRepository.listArticles({ moduleSlug: slug, userId: auth.user.id }),
        guidanceRepository.listFields({ moduleSlug: slug, page: 1, pageSize: 100 }),
        guidanceRepository.listFeatures({ moduleSlug: slug, page: 1, pageSize: 100 }),
        guidanceRepository.listWorkflows({ moduleSlug: slug, page: 1, pageSize: 100 }),
        guidanceRepository.listRelationships(slug),
        guidanceRepository.listImpactRules({ moduleSlug: slug, page: 1, pageSize: 100 }),
        guidanceRepository.listFaqs({ moduleSlug: slug }),
      ]);

    const articles = articlesAll.filter((a) => isGuidanceItemVisible(auth, a, false));
    const faqs = faqsAll.filter((f) => isGuidanceItemVisible(auth, f, false));

    return {
      module: mod,
      articles,
      fields: fieldsRes.items,
      features: featuresRes.items,
      workflows: workflowsRes.items,
      incomingRelationships: allRels.filter((r) => r.targetModuleSlug === slug),
      outgoingRelationships: allRels.filter((r) => r.sourceModuleSlug === slug),
      impactRules: impactsRes.items,
      faqs,
    };
  },

  async listCategories() {
    await this.ensureCatalogReady();
    return guidanceRepository.listCategories();
  },

  async listArticles(
    query: ListGuidanceArticlesQuery,
    auth: AuthContext,
    forAdmin = false,
  ): Promise<{ items: GuidanceArticleSummary[]; total: number }> {
    await this.ensureCatalogReady();
    const includeDrafts = forAdmin && isGuidanceManager(auth);
    const all = await guidanceRepository.listArticles({
      ...query,
      includeDrafts,
      userId: auth.user.id,
    });

    const filtered = all.filter((a) => {
      if (!isGuidanceItemVisible(auth, a, includeDrafts)) return false;
      if (query.roleCode) {
        if (a.visibleRoleCodes.length > 0 && !a.visibleRoleCodes.includes(query.roleCode)) {
          return false;
        }
      }
      return true;
    });

    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      total,
      items: filtered.slice(start, start + query.pageSize),
    };
  },

  async getArticleDetail(slugOrId: string, auth: AuthContext): Promise<GuidanceArticleDetail> {
    await this.ensureCatalogReady();
    const canSeeDrafts = isGuidanceManager(auth);
    const article = await guidanceRepository.findArticleBySlugOrId(
      slugOrId,
      auth.user.id,
      canSeeDrafts,
    );

    if (!article) {
      throw new NotFoundError(`Guidance article "${slugOrId}" not found`);
    }

    if (!isGuidanceItemVisible(auth, article, canSeeDrafts)) {
      throw new ForbiddenError('You do not have role visibility to view this guide');
    }

    const settings = await guidanceRepository.getSettings();
    if (settings.enableViewTracking && article.status === 'published') {
      void guidanceRepository.recordArticleView(article.id, auth.user.id).catch(() => {});
    }

    if (!settings.showTechnicalReferencesToAll && !isGuidanceManager(auth)) {
      return {
        ...article,
        sourceReferences: [],
      };
    }

    return article;
  },

  async toggleFavorite(articleId: string, auth: AuthContext) {
    const existing = await guidanceRepository.findArticleBySlugOrId(
      articleId,
      auth.user.id,
      isGuidanceManager(auth),
    );
    if (!existing) throw new NotFoundError('Guidance article not found');
    return guidanceRepository.toggleFavorite(existing.id, auth.user.id);
  },

  async submitFeedback(
    input: { targetType: 'article' | 'faq' | 'field'; targetId: string; isHelpful: boolean; comment?: string },
    auth: AuthContext,
  ) {
    const settings = await guidanceRepository.getSettings();
    if (!settings.enableFeedback) {
      throw new ForbiddenError('Feedback collection is currently disabled in Guidance settings');
    }
    return guidanceRepository.recordFeedback({
      userId: auth.user.id,
      ...input,
    });
  },

  async listFields(query: ListGuidanceFieldsQuery, auth: AuthContext) {
    await this.ensureCatalogReady();
    return guidanceRepository.listFields({
      ...query,
      includeDrafts: isGuidanceManager(auth),
    });
  },

  async getFieldDetail(id: string) {
    await this.ensureCatalogReady();
    const field = await guidanceRepository.findFieldById(id);
    if (!field) throw new NotFoundError('Field dictionary entry not found');
    return field;
  },

  async listFeatures(query: ListGuidanceFeaturesQuery, auth: AuthContext) {
    await this.ensureCatalogReady();
    return guidanceRepository.listFeatures({
      ...query,
      includeDrafts: isGuidanceManager(auth),
    });
  },

  async listWorkflows(query: ListGuidanceWorkflowsQuery, auth: AuthContext) {
    await this.ensureCatalogReady();
    return guidanceRepository.listWorkflows({
      ...query,
      includeDrafts: isGuidanceManager(auth),
    });
  },

  async getConnectionsGraph(moduleSlug?: string): Promise<GuidanceConnectionsGraphResponse> {
    await this.ensureCatalogReady();
    const [nodes, edges] = await Promise.all([
      guidanceRepository.listModules(),
      guidanceRepository.listRelationships(moduleSlug),
    ]);
    return { nodes, edges };
  },

  async listImpactRules(query: ListGuidanceImpactQuery) {
    await this.ensureCatalogReady();
    return guidanceRepository.listImpactRules(query);
  },

  async listFaqs(
    query: ListGuidanceFaqsQuery,
    auth: AuthContext,
    forAdmin = false,
  ) {
    await this.ensureCatalogReady();
    const includeDrafts = forAdmin && isGuidanceManager(auth);
    const rows = await guidanceRepository.listFaqs({ ...query, includeDrafts });
    const filtered = rows.filter((f) => isGuidanceItemVisible(auth, f, includeDrafts));
    const start = (query.page - 1) * query.pageSize;
    return {
      total: filtered.length,
      items: filtered.slice(start, start + query.pageSize),
    };
  },

  async listGlossary(query: ListGuidanceGlossaryQuery, auth: AuthContext) {
    await this.ensureCatalogReady();
    return guidanceRepository.listGlossary({
      ...query,
      includeDrafts: isGuidanceManager(auth),
    });
  },

  async searchAll(
    query: { q: string; type: string; moduleSlug?: string; page: number; pageSize: number },
    auth: AuthContext,
  ): Promise<{ items: GuidanceSearchResultItem[]; total: number }> {
    await this.ensureCatalogReady();
    const [articlesAll, faqsAll] = await Promise.all([
      guidanceRepository.listArticles({ userId: auth.user.id, includeDrafts: false }),
      guidanceRepository.listFaqs({ includeDrafts: false }),
    ]);

    const visibleArticles = articlesAll.filter((a) => isGuidanceItemVisible(auth, a, false));
    const visibleFaqs = faqsAll.filter((f) => isGuidanceItemVisible(auth, f, false));

    const results = await guidanceRepository.searchAllEntities({
      q: query.q,
      type: query.type,
      moduleSlug: query.moduleSlug,
      visibleArticles,
      visibleFaqs,
    });

    const start = (query.page - 1) * query.pageSize;
    return {
      total: results.length,
      items: results.slice(start, start + query.pageSize),
    };
  },

  async getSettings() {
    return guidanceRepository.getSettings();
  },
};
