import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  createGuidanceArticleSchema,
  guidanceArticleWorkflowActionSchema,
  guidanceFeedbackInputSchema,
  guidanceSearchQuerySchema,
  listGuidanceArticlesQuerySchema,
  listGuidanceFaqsQuerySchema,
  listGuidanceFeaturesQuerySchema,
  listGuidanceFieldsQuerySchema,
  listGuidanceGlossaryQuerySchema,
  listGuidanceImpactQuerySchema,
  listGuidanceWorkflowsQuerySchema,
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
import { UnauthorizedError } from '../../shared/errors/app-error.js';
import { buildPaginationMeta, getActorMeta } from '../../shared/http/actor-meta.js';
import { sendSuccess } from '../../shared/http/response.js';
import { getAuthContext } from '../auth/auth.context.js';
import { guidanceAdminService } from './guidance-admin.service.js';
import { guidanceService } from './guidance.service.js';

const uuidParamSchema = z.object({ id: z.string().uuid() });
const slugParamSchema = z.object({ slug: z.string().trim().min(1).max(120) });

function requireAuthCtx(req: Request) {
  const auth = getAuthContext(req);
  if (!auth) throw new UnauthorizedError();
  return auth;
}

export const guidanceController = {
  async getDashboard(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      sendSuccess(req, res, await guidanceService.getDashboard(auth));
    } catch (err) {
      next(err);
    }
  },

  async searchAll(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = guidanceSearchQuerySchema.parse(req.query);
      const result = await guidanceService.searchAll(query, auth);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async listModules(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      sendSuccess(req, res, await guidanceService.listModules());
    } catch (err) {
      next(err);
    }
  },

  async getModuleDetail(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const { slug } = slugParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceService.getModuleDetail(slug, auth));
    } catch (err) {
      next(err);
    }
  },

  async listCategories(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      sendSuccess(req, res, await guidanceService.listCategories());
    } catch (err) {
      next(err);
    }
  },

  async listArticles(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceArticlesQuerySchema.parse(req.query);
      const result = await guidanceService.listArticles(query, auth, false);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async getArticleDetail(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const { slug } = slugParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceService.getArticleDetail(slug, auth));
    } catch (err) {
      next(err);
    }
  },

  async toggleFavorite(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceService.toggleFavorite(id, auth));
    } catch (err) {
      next(err);
    }
  },

  async submitFeedback(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const input = guidanceFeedbackInputSchema.parse(req.body);
      sendSuccess(req, res, await guidanceService.submitFeedback(input, auth), 201);
    } catch (err) {
      next(err);
    }
  },

  async listFields(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceFieldsQuerySchema.parse(req.query);
      const result = await guidanceService.listFields(query, auth);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async getFieldDetail(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceService.getFieldDetail(id));
    } catch (err) {
      next(err);
    }
  },

  async listFeatures(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceFeaturesQuerySchema.parse(req.query);
      const result = await guidanceService.listFeatures(query, auth);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async listWorkflows(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceWorkflowsQuerySchema.parse(req.query);
      const result = await guidanceService.listWorkflows(query, auth);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async getConnections(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      const moduleSlug =
        typeof req.query.moduleSlug === 'string' && req.query.moduleSlug.trim()
          ? req.query.moduleSlug.trim()
          : undefined;
      sendSuccess(req, res, await guidanceService.getConnectionsGraph(moduleSlug));
    } catch (err) {
      next(err);
    }
  },

  async listImpactRules(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      const query = listGuidanceImpactQuerySchema.parse(req.query);
      const result = await guidanceService.listImpactRules(query);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async listFaqs(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceFaqsQuerySchema.parse(req.query);
      const result = await guidanceService.listFaqs(query, auth, false);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async listGlossary(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceGlossaryQuerySchema.parse(req.query);
      const result = await guidanceService.listGlossary(query, auth);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async getSettings(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      sendSuccess(req, res, await guidanceService.getSettings());
    } catch (err) {
      next(err);
    }
  },

  // --- Admin Endpoints ---
  async adminListArticles(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const query = listGuidanceArticlesQuerySchema.parse(req.query);
      const result = await guidanceService.listArticles(query, auth, true);
      sendSuccess(
        req,
        res,
        result.items,
        200,
        buildPaginationMeta(query.page, query.pageSize, result.total),
      );
    } catch (err) {
      next(err);
    }
  },

  async adminCreateArticle(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const input = createGuidanceArticleSchema.parse(req.body);
      sendSuccess(req, res, await guidanceAdminService.createArticle(input, auth, actor), 201);
    } catch (err) {
      next(err);
    }
  },

  async adminUpdateArticle(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      const input = updateGuidanceArticleSchema.parse(req.body);
      sendSuccess(req, res, await guidanceAdminService.updateArticle(id, input, auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async adminWorkflowArticle(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      const input = guidanceArticleWorkflowActionSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.transitionArticleWorkflow(id, input, auth, actor),
      );
    } catch (err) {
      next(err);
    }
  },

  async adminListVersions(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceAdminService.listVersions(id));
    } catch (err) {
      next(err);
    }
  },

  async adminRestoreVersion(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id, versionId } = z
        .object({ id: z.string().uuid(), versionId: z.string().uuid() })
        .parse(req.params);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.restoreVersion(id, versionId, auth, actor),
      );
    } catch (err) {
      next(err);
    }
  },

  async adminDeleteArticle(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceAdminService.deleteArticle(id, auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertField(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceFieldSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertField(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminDeleteField(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceAdminService.deleteField(id, auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertFeature(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceFeatureSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertFeature(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertWorkflow(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceWorkflowSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertWorkflow(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertRelationship(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceRelationshipSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertRelationship(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertImpact(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceImpactRuleSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertImpactRule(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertFaq(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceFaqSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertFaq(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminDeleteFaq(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceAdminService.deleteFaq(id, auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertGlossary(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceGlossarySchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertGlossary(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminDeleteGlossary(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const { id } = uuidParamSchema.parse(req.params);
      sendSuccess(req, res, await guidanceAdminService.deleteGlossary(id, auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertCategory(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceCategorySchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertCategory(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminListAnnouncements(req: Request, res: Response, next: NextFunction) {
    try {
      requireAuthCtx(req);
      sendSuccess(req, res, await guidanceAdminService.listAllAnnouncementsAdmin());
    } catch (err) {
      next(err);
    }
  },

  async adminUpsertAnnouncement(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const id = req.params.id ? uuidParamSchema.parse(req.params).id : null;
      const input = upsertGuidanceAnnouncementSchema.parse(req.body);
      sendSuccess(
        req,
        res,
        await guidanceAdminService.upsertAnnouncement(id, input, auth, actor),
        id ? 200 : 201,
      );
    } catch (err) {
      next(err);
    }
  },

  async adminSyncCatalog(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      sendSuccess(req, res, await guidanceAdminService.syncCatalog(auth, actor));
    } catch (err) {
      next(err);
    }
  },

  async updateSettings(req: Request, res: Response, next: NextFunction) {
    try {
      const auth = requireAuthCtx(req);
      const actor = getActorMeta(req);
      const input = updateGuidanceSettingsSchema.parse(req.body);
      sendSuccess(req, res, await guidanceAdminService.updateSettings(input, auth, actor));
    } catch (err) {
      next(err);
    }
  },
};
