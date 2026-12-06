import { Router } from 'express';
import { requireAnyPermission, requireAuth, requirePermission } from '../../middleware/auth.js';
import { guidanceController } from './guidance.controller.js';

export function createGuidanceRouter(): Router {
  const router = Router();
  router.use(requireAuth);

  // Authenticated Guidance Reader Endpoints
  router.get('/dashboard', requirePermission('guidance.read'), guidanceController.getDashboard);
  router.get('/search', requirePermission('guidance.read'), guidanceController.searchAll);
  router.get('/modules', requirePermission('guidance.read'), guidanceController.listModules);
  router.get('/modules/:slug', requirePermission('guidance.read'), guidanceController.getModuleDetail);
  router.get('/categories', requirePermission('guidance.read'), guidanceController.listCategories);
  router.get('/articles', requirePermission('guidance.read'), guidanceController.listArticles);
  router.get('/articles/:slug', requirePermission('guidance.read'), guidanceController.getArticleDetail);
  router.post(
    '/favorites/:id/toggle',
    requirePermission('guidance.read'),
    guidanceController.toggleFavorite,
  );
  router.post('/feedback', requirePermission('guidance.read'), guidanceController.submitFeedback);
  router.get('/fields', requirePermission('guidance.read'), guidanceController.listFields);
  router.get('/fields/:id', requirePermission('guidance.read'), guidanceController.getFieldDetail);
  router.get('/features', requirePermission('guidance.read'), guidanceController.listFeatures);
  router.get('/workflows', requirePermission('guidance.read'), guidanceController.listWorkflows);
  router.get('/relationships', requirePermission('guidance.read'), guidanceController.getConnections);
  router.get('/impact-analysis', requirePermission('guidance.read'), guidanceController.listImpactRules);
  router.get('/faqs', requirePermission('guidance.read'), guidanceController.listFaqs);
  router.get('/glossary', requirePermission('guidance.read'), guidanceController.listGlossary);
  router.get('/settings', requirePermission('guidance.read'), guidanceController.getSettings);

  // Guidance Administration, Workflow, Publishing & Catalog Management
  router.get(
    '/admin/articles',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminListArticles,
  );
  router.post(
    '/admin/articles',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminCreateArticle,
  );
  router.patch(
    '/admin/articles/:id',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminUpdateArticle,
  );
  router.post(
    '/admin/articles/:id/workflow',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminWorkflowArticle,
  );
  router.get(
    '/admin/articles/:id/versions',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminListVersions,
  );
  router.post(
    '/admin/articles/:id/versions/:versionId/restore',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminRestoreVersion,
  );
  router.delete(
    '/admin/articles/:id',
    requirePermission('guidance.delete'),
    guidanceController.adminDeleteArticle,
  );

  router.post(
    '/admin/fields',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertField,
  );
  router.patch(
    '/admin/fields/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertField,
  );
  router.delete(
    '/admin/fields/:id',
    requirePermission('guidance.delete'),
    guidanceController.adminDeleteField,
  );

  router.post(
    '/admin/features',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertFeature,
  );
  router.patch(
    '/admin/features/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertFeature,
  );

  router.post(
    '/admin/workflows',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertWorkflow,
  );
  router.patch(
    '/admin/workflows/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertWorkflow,
  );

  router.post(
    '/admin/relationships',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertRelationship,
  );
  router.patch(
    '/admin/relationships/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertRelationship,
  );

  router.post(
    '/admin/impacts',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertImpact,
  );
  router.patch(
    '/admin/impacts/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertImpact,
  );

  router.post(
    '/admin/faqs',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertFaq,
  );
  router.patch(
    '/admin/faqs/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertFaq,
  );
  router.delete(
    '/admin/faqs/:id',
    requirePermission('guidance.delete'),
    guidanceController.adminDeleteFaq,
  );

  router.post(
    '/admin/glossary',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertGlossary,
  );
  router.patch(
    '/admin/glossary/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertGlossary,
  );
  router.delete(
    '/admin/glossary/:id',
    requirePermission('guidance.delete'),
    guidanceController.adminDeleteGlossary,
  );

  router.post(
    '/admin/categories',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertCategory,
  );
  router.patch(
    '/admin/categories/:id',
    requirePermission('guidance.manage'),
    guidanceController.adminUpsertCategory,
  );

  router.get(
    '/admin/announcements',
    requireAnyPermission(['guidance.manage', 'guidance.settings.manage']),
    guidanceController.adminListAnnouncements,
  );
  router.post(
    '/admin/announcements',
    requireAnyPermission(['guidance.manage', 'guidance.settings.manage']),
    guidanceController.adminUpsertAnnouncement,
  );
  router.patch(
    '/admin/announcements/:id',
    requireAnyPermission(['guidance.manage', 'guidance.settings.manage']),
    guidanceController.adminUpsertAnnouncement,
  );

  router.post(
    '/admin/sync-catalog',
    requireAnyPermission(['guidance.manage', 'guidance.publish']),
    guidanceController.adminSyncCatalog,
  );

  router.put(
    '/settings',
    requirePermission('guidance.settings.manage'),
    guidanceController.updateSettings,
  );

  return router;
}
