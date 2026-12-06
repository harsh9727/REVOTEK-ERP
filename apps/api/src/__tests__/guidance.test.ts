import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGuidanceArticleSchema, isSafeGuidanceUrl } from '@revotek/shared';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { PERMISSION_CATALOG, INITIAL_ROLES } from '../db/seed/rbac-catalog.js';
import * as auditService from '../modules/audit/audit.service.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { hashSessionToken } from '../modules/auth/password.js';
import { guidanceAdminService } from '../modules/guidance/guidance-admin.service.js';
import { guidanceService } from '../modules/guidance/guidance.service.js';
import { isGuidanceItemVisible, isGuidanceManager } from '../modules/guidance/guidance.scope.js';
import { GUIDANCE_SEED_MODULES } from '../modules/guidance/guidance-seed.data.js';
import {
  buildSeedModuleArticles,
  GUIDANCE_SEED_FAQS,
  GUIDANCE_SEED_FEATURES,
  GUIDANCE_SEED_FIELDS,
  GUIDANCE_SEED_GLOSSARY,
  GUIDANCE_SEED_IMPACTS,
  GUIDANCE_SEED_RELATIONSHIPS,
  GUIDANCE_SEED_WORKFLOWS,
} from '../modules/guidance/guidance-seed.data2.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const ARTICLE_ID = '22222222-2222-4222-8222-222222222222';

function makeAuthSession(roleCode: string, permissions: string[]) {
  return {
    sessionId: '88888888-8888-4888-8888-888888888888',
    csrfToken: 'csrf-token',
    user: {
      id: USER_ID,
      email: `${roleCode}@revotek.in`,
      fullName: `User ${roleCode}`,
      phone: null,
      status: 'active' as const,
      departmentName: 'Operations',
      designationName: 'Staff',
      mustResetPassword: false,
    },
    roles: [{ id: '99999999-9999-4999-8999-999999999999', code: roleCode, name: roleCode }],
    permissions,
  };
}

function mockAuth(roleCode: string, permissions: string[]) {
  vi.spyOn(authRepository, 'findActiveSessionContext').mockResolvedValue(
    makeAuthSession(roleCode, permissions),
  );
}

describe('Guidance & Knowledge Center — Catalog, Security, RBAC & Workflows', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'test',
      PORT: '4000',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/revotek_erp_test',
      LOG_LEVEL: 'silent',
    };
    resetEnvCache();
    vi.spyOn(auditService, 'recordAuditEvent').mockResolvedValue();
  });

  afterEach(() => {
    process.env = originalEnv;
    resetEnvCache();
    vi.restoreAllMocks();
  });

  it('covers all 21 ERP domains plus Guidance Center cleanly with valid statuses and unique slugs', () => {
    expect(GUIDANCE_SEED_MODULES.length).toBe(22);
    const slugs = new Set(GUIDANCE_SEED_MODULES.map((m) => m.slug));
    expect(slugs.size).toBe(22);

    const complaintMod = GUIDANCE_SEED_MODULES.find((m) => m.slug === 'complaint-service');
    expect(complaintMod?.implementationStatus).toBe('partially_implemented');

    const settingsMod = GUIDANCE_SEED_MODULES.find((m) => m.slug === 'settings');
    expect(settingsMod?.implementationStatus).toBe('partially_implemented');

    const articles = buildSeedModuleArticles();
    const articleSlugs = new Set(articles.map((a) => a.slug));
    expect(articleSlugs.size).toBe(articles.length);
    expect(articles.length).toBeGreaterThanOrEqual(35);

    expect(new Set(GUIDANCE_SEED_FEATURES.map((f) => f.featureCode)).size).toBe(
      GUIDANCE_SEED_FEATURES.length,
    );
    expect(new Set(GUIDANCE_SEED_WORKFLOWS.map((w) => w.workflowCode)).size).toBe(
      GUIDANCE_SEED_WORKFLOWS.length,
    );
    expect(new Set(GUIDANCE_SEED_GLOSSARY.map((g) => g.term)).size).toBe(
      GUIDANCE_SEED_GLOSSARY.length,
    );
    expect(GUIDANCE_SEED_FIELDS.length).toBeGreaterThanOrEqual(20);
    expect(GUIDANCE_SEED_RELATIONSHIPS.length).toBeGreaterThanOrEqual(14);
    expect(GUIDANCE_SEED_FAQS.filter((f) => f.entryKind === 'troubleshooting').length).toBeGreaterThanOrEqual(5);

    const amcCreateImpact = GUIDANCE_SEED_IMPACTS.find(
      (i) => i.moduleSlug === 'amc' && i.operationType === 'create',
    );
    expect(amcCreateImpact).toBeDefined();
    expect(amcCreateImpact?.affectedModules.find((m) => m.moduleSlug === 'finance')?.impactLevel).toBe('none');
    expect(amcCreateImpact?.affectedModules.find((m) => m.moduleSlug === 'tasks')?.impactLevel).toBe('none');
  });

  it('seeds guidance.read across all active roles in RBAC catalog', () => {
    const codes = new Set(PERMISSION_CATALOG.map((p) => p.code));
    expect(codes.has('guidance.read')).toBe(true);
    expect(codes.has('guidance.manage')).toBe(true);
    expect(codes.has('guidance.publish')).toBe(true);
    expect(codes.has('guidance.delete')).toBe(true);
    expect(codes.has('guidance.settings.manage')).toBe(true);

    for (const role of INITIAL_ROLES) {
      const hasRead =
        role.permissionCodes[0] === '*' || role.permissionCodes.includes('guidance.read');
      expect(hasRead).toBe(true);
    }
  });

  it('prevents stored XSS link URLs via strict URL protocol validation', () => {
    expect(isSafeGuidanceUrl('/guidance/guides/guide-amc')).toBe(true);
    expect(isSafeGuidanceUrl('https://revotek.in/docs')).toBe(true);
    expect(isSafeGuidanceUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeGuidanceUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeGuidanceUrl('//evil.example.com')).toBe(false);

    const badArticle = createGuidanceArticleSchema.safeParse({
      slug: 'xss-test-guide',
      title: 'XSS Safety Test',
      summary: 'Ensures dangerous href links are blocked cleanly.',
      articleType: 'tutorial',
      contentBlocks: [
        { type: 'link', label: 'Unsafe Link', href: 'javascript:alert(document.cookie)' },
      ],
    });
    expect(badArticle.success).toBe(false);
  });

  it('enforces draft isolation and role visibility inside guidance.scope', () => {
    const technicianAuth = makeAuthSession('technician', ['guidance.read']);
    const financeAuth = makeAuthSession('finance_manager', ['guidance.read']);
    const managerAuth = makeAuthSession('system_admin', ['guidance.read', 'guidance.manage']);

    expect(isGuidanceManager(technicianAuth as never)).toBe(false);
    expect(isGuidanceManager(managerAuth as never)).toBe(true);

    // Unpublished guide cannot be seen by normal reader
    expect(
      isGuidanceItemVisible(
        technicianAuth as never,
        { status: 'draft', visibleRoleCodes: [] },
        false,
      ),
    ).toBe(false);

    // Role-scoped guide visible only to matching roles (or manager)
    expect(
      isGuidanceItemVisible(
        technicianAuth as never,
        { status: 'published', visibleRoleCodes: ['finance_manager'] },
        false,
      ),
    ).toBe(false);
    expect(
      isGuidanceItemVisible(
        financeAuth as never,
        { status: 'published', visibleRoleCodes: ['finance_manager'] },
        false,
      ),
    ).toBe(true);
  });

  it('rejects unauthenticated access and forbids non-managers from Guidance CMS endpoints', async () => {
    const app = createApp();
    const unauth = await request(app).get('/api/v1/guidance/dashboard');
    expect(unauth.status).toBe(401);

    mockAuth('employee', ['guidance.read']);
    const bearer = 'Bearer test-session-token';
    expect(hashSessionToken('test-session-token').length).toBe(64);

    vi.spyOn(guidanceService, 'listModules').mockResolvedValue([]);
    const okRes = await request(app)
      .get('/api/v1/guidance/modules')
      .set('Authorization', bearer);
    expect(okRes.status).toBe(200);

    const adminListBlocked = await request(app)
      .get('/api/v1/guidance/admin/articles')
      .set('Authorization', bearer);
    expect(adminListBlocked.status).toBe(403);

    const createBlocked = await request(app)
      .post('/api/v1/guidance/admin/articles')
      .set('Authorization', bearer)
      .send({ slug: 'new-doc', title: 'Test' });
    expect(createBlocked.status).toBe(403);

    const settingsBlocked = await request(app)
      .put('/api/v1/guidance/settings')
      .set('Authorization', bearer)
      .send({ defaultLanguage: 'bilingual' });
    expect(settingsBlocked.status).toBe(403);
  });

  it('permits guidance.manage + guidance.publish workflow actions cleanly', async () => {
    const app = createApp();
    mockAuth('system_admin', ['guidance.read', 'guidance.manage', 'guidance.publish']);
    const bearer = 'Bearer test-session-token';

    vi.spyOn(guidanceAdminService, 'transitionArticleWorkflow').mockResolvedValue({
      id: ARTICLE_ID,
      slug: 'guide-amc',
      title: 'AMC Module Guide',
      summary: 'Complete AMC guide',
      articleType: 'module_guide',
      moduleId: null,
      moduleSlug: 'amc',
      moduleName: 'AMC',
      categoryId: null,
      categoryName: 'Module Guides',
      status: 'published',
      verificationStatus: 'verified_implemented',
      searchTags: [],
      visibleRoleCodes: [],
      requiredPermissionCode: null,
      estimatedReadMinutes: 5,
      isQuickStart: true,
      isPopular: true,
      isSystemGuide: true,
      currentVersion: 2,
      viewCount: 10,
      helpfulCount: 3,
      notHelpfulCount: 0,
      isFavorited: false,
      publishedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      contentBlocks: [{ type: 'paragraph', text: 'Updated content' }],
      relatedArticleSlugs: [],
      sourceReferences: [],
      coverMediaAssetId: null,
      authorName: 'System Admin',
      reviewerName: 'System Admin',
      publishedByName: 'System Admin',
      previousArticle: null,
      nextArticle: null,
      relatedArticles: [],
      linkedFields: [],
    });

    const pubRes = await request(app)
      .post(`/api/v1/guidance/admin/articles/${ARTICLE_ID}/workflow`)
      .set('Authorization', bearer)
      .send({ action: 'publish', note: 'Verified ready' });

    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe('published');
  });
});
