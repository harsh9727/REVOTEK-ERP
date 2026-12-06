import type {
  GuidanceAnnouncementItem,
  GuidanceArticleDetail,
  GuidanceArticleSummary,
  GuidanceArticleVersionItem,
  GuidanceCategoryItem,
  GuidanceConnectionsGraphResponse,
  GuidanceDashboardSummary,
  GuidanceFaqItem,
  GuidanceFeatureItem,
  GuidanceFieldItem,
  GuidanceGlossaryItem,
  GuidanceImpactRuleItem,
  GuidanceModuleDetailResponse,
  GuidanceModuleItem,
  GuidanceSearchResultItem,
  GuidanceSettingsConfig,
  GuidanceWorkflowItem,
  PaginationMeta,
} from '@revotek/shared';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api/client';

export const guidanceApi = {
  getDashboard: async () => (await apiGet<GuidanceDashboardSummary>('/guidance/dashboard')).data,

  searchAll: async (params: {
    q: string;
    type?: string;
    moduleSlug?: string;
    page?: number;
    pageSize?: number;
  }) => {
    const res = await apiGet<GuidanceSearchResultItem[]>('/guidance/search', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  listModules: async () => (await apiGet<GuidanceModuleItem[]>('/guidance/modules')).data,

  getModuleDetail: async (slug: string) =>
    (await apiGet<GuidanceModuleDetailResponse>(`/guidance/modules/${slug}`)).data,

  listCategories: async () =>
    (await apiGet<GuidanceCategoryItem[]>('/guidance/categories')).data,

  listArticles: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceArticleSummary[]>('/guidance/articles', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  getArticleDetail: async (slug: string) =>
    (await apiGet<GuidanceArticleDetail>(`/guidance/articles/${slug}`)).data,

  toggleFavorite: async (articleId: string) =>
    (await apiPost<{ isFavorited: boolean }>(`/guidance/favorites/${articleId}/toggle`)).data,

  submitFeedback: async (body: {
    targetType: 'article' | 'faq' | 'field';
    targetId: string;
    isHelpful: boolean;
    comment?: string;
  }) =>
    (
      await apiPost<{ helpfulCount: number; notHelpfulCount: number }>(
        '/guidance/feedback',
        body,
      )
    ).data,

  listFields: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceFieldItem[]>('/guidance/fields', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  getFieldDetail: async (id: string) =>
    (await apiGet<GuidanceFieldItem>(`/guidance/fields/${id}`)).data,

  listFeatures: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceFeatureItem[]>('/guidance/features', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  listWorkflows: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceWorkflowItem[]>('/guidance/workflows', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  getConnections: async (moduleSlug?: string) =>
    (
      await apiGet<GuidanceConnectionsGraphResponse>('/guidance/relationships', {
        moduleSlug,
      })
    ).data,

  listImpactRules: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceImpactRuleItem[]>('/guidance/impact-analysis', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  listFaqs: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceFaqItem[]>('/guidance/faqs', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  listGlossary: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceGlossaryItem[]>('/guidance/glossary', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  getSettings: async () => (await apiGet<GuidanceSettingsConfig>('/guidance/settings')).data,

  updateSettings: async (body: GuidanceSettingsConfig) =>
    (await apiPut<GuidanceSettingsConfig>('/guidance/settings', body)).data,

  // --- Admin ---
  adminListArticles: async (params?: Record<string, string | number | boolean | undefined>) => {
    const res = await apiGet<GuidanceArticleSummary[]>('/guidance/admin/articles', params);
    return {
      items: res.data,
      pagination: res.meta?.pagination as PaginationMeta | undefined,
    };
  },

  adminCreateArticle: async (body: unknown) =>
    (await apiPost<GuidanceArticleDetail>('/guidance/admin/articles', body)).data,

  adminUpdateArticle: async (id: string, body: unknown) =>
    (await apiPatch<GuidanceArticleDetail>(`/guidance/admin/articles/${id}`, body)).data,

  adminWorkflowArticle: async (
    id: string,
    action: 'submit_review' | 'approve' | 'publish' | 'unpublish' | 'archive' | 'restore',
    note?: string,
  ) =>
    (
      await apiPost<GuidanceArticleDetail>(`/guidance/admin/articles/${id}/workflow`, {
        action,
        note,
      })
    ).data,

  adminListVersions: async (articleId: string) =>
    (await apiGet<GuidanceArticleVersionItem[]>(`/guidance/admin/articles/${articleId}/versions`))
      .data,

  adminRestoreVersion: async (articleId: string, versionId: string) =>
    (
      await apiPost<GuidanceArticleDetail>(
        `/guidance/admin/articles/${articleId}/versions/${versionId}/restore`,
      )
    ).data,

  adminDeleteArticle: async (id: string) =>
    (await apiDelete(`/guidance/admin/articles/${id}`)).data,

  adminUpsertField: async (id: string | null, body: unknown) =>
    id
      ? (await apiPatch<GuidanceFieldItem>(`/guidance/admin/fields/${id}`, body)).data
      : (await apiPost<GuidanceFieldItem>('/guidance/admin/fields', body)).data,

  adminUpsertFaq: async (id: string | null, body: unknown) =>
    id
      ? (await apiPatch<GuidanceFaqItem>(`/guidance/admin/faqs/${id}`, body)).data
      : (await apiPost<GuidanceFaqItem>('/guidance/admin/faqs', body)).data,

  adminDeleteFaq: async (id: string) => (await apiDelete(`/guidance/admin/faqs/${id}`)).data,

  adminUpsertGlossary: async (id: string | null, body: unknown) =>
    id
      ? (await apiPatch<GuidanceGlossaryItem>(`/guidance/admin/glossary/${id}`, body)).data
      : (await apiPost<GuidanceGlossaryItem>('/guidance/admin/glossary', body)).data,

  adminDeleteGlossary: async (id: string) =>
    (await apiDelete(`/guidance/admin/glossary/${id}`)).data,

  adminListAnnouncements: async () =>
    (await apiGet<GuidanceAnnouncementItem[]>('/guidance/admin/announcements')).data,

  adminUpsertAnnouncement: async (id: string | null, body: unknown) =>
    id
      ? (await apiPatch<GuidanceAnnouncementItem>(`/guidance/admin/announcements/${id}`, body))
          .data
      : (await apiPost<GuidanceAnnouncementItem>('/guidance/admin/announcements', body)).data,

  adminSyncCatalog: async () =>
    (
      await apiPost<{ modules: number; articles: number; fields: number }>(
        '/guidance/admin/sync-catalog',
      )
    ).data,
};
