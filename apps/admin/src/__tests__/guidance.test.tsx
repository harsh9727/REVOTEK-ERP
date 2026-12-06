import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUserSummary } from '@revotek/shared';
import { IMPLEMENTED_PATHS } from '../App';
import { ToastProvider } from '../components/shared/ToastProvider';
import { filterNavigationByPermissions, NAV_MODULES } from '../config/navigation';
import { GuidanceBlockRenderer } from '../features/guidance/components/GuidanceBlockRenderer';
import { GuidanceGlossaryPage } from '../features/guidance/GuidanceGlossaryPage';
import { PermissionProvider } from '../lib/auth/permissions';
import * as apiClient from '../lib/api/client';

const TEST_TECH_USER: AuthenticatedUserSummary = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'tech@revotek.in',
  fullName: 'Field Technician',
  phone: null,
  status: 'active',
  mustChangePassword: false,
  lastLoginAt: null,
  roles: [{ id: '22222222-2222-4222-8222-222222222222', code: 'technician', name: 'Technician' }],
  permissions: ['guidance.read', 'tasks.read'],
  csrfToken: 'csrf-token',
};

function renderGuidance(ui: React.ReactNode, initialUser = TEST_TECH_USER) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <PermissionProvider initialUser={initialUser} skipInitialFetch>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </PermissionProvider>
    </QueryClientProvider>,
  );
}

describe('Guidance & Knowledge Center UI', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers all 16 Guidance sidebar routes inside IMPLEMENTED_PATHS and gates Admin links', () => {
    const guidanceNav = NAV_MODULES.find((m) => m.id === 'guidance');
    expect(guidanceNav).toBeDefined();
    expect(guidanceNav?.items.length).toBe(16);

    for (const item of guidanceNav?.items ?? []) {
      expect(IMPLEMENTED_PATHS.has(item.path)).toBe(true);
    }

    const techVisible = filterNavigationByPermissions(NAV_MODULES, (p) =>
      !p || TEST_TECH_USER.permissions.includes(p),
    );
    const techGuidance = techVisible.find((m) => m.id === 'guidance');
    expect(techGuidance?.items.some((i) => i.path === '/guidance/dashboard')).toBe(true);
    expect(techGuidance?.items.some((i) => i.path === '/guidance/admin')).toBe(false);
    expect(techGuidance?.items.some((i) => i.path === '/guidance/settings')).toBe(false);
  });

  it('renders structured content blocks safely without executing javascript: URLs', () => {
    renderGuidance(
      <GuidanceBlockRenderer
        blocks={[
          { type: 'heading', level: 2, text: 'AMC Overview', anchorId: 'overview' },
          { type: 'paragraph', text: 'Create contracts cleanly.' },
          {
            type: 'callout',
            variant: 'tip',
            title: 'Gujarati Tip',
            text: 'Check holiday calendar before scheduling.',
            gujaratiText: 'રજાનું કેલેન્ડર તપાસો.',
          },
          { type: 'link', label: 'Bad JS Link', href: 'javascript:alert(1)' },
          { type: 'link', label: 'Safe Route', href: '/amc/contracts' },
        ]}
      />,
    );

    expect(screen.getByText('AMC Overview')).toBeTruthy();
    expect(screen.getByText(/રજાનું કેલેન્ડર તપાસો/)).toBeTruthy();
    expect(screen.queryByText('Bad JS Link')).toBeNull();
    expect(screen.getByText('Safe Route')).toBeTruthy();
  });

  it('renders Bilingual English + Gujarati Glossary and toggles Gujarati view cleanly', async () => {
    vi.spyOn(apiClient, 'apiGet').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'g1',
          term: 'AMC (Annual Maintenance Contract)',
          gujaratiTerm: 'વાર્ષિક જાળવણી કરાર (AMC)',
          shortDefinition: '12-month elevator maintenance contract.',
          gujaratiExplanation: 'લિફ્ટની નિયમિત સર્વિસ કરાર.',
          businessMeaning: 'Core recurring SLA service contract.',
          moduleId: null,
          moduleSlug: 'amc',
          moduleName: 'AMC Management',
          exampleUsage: null,
          relatedTerms: ['Preventive Maintenance'],
          status: 'published',
          updatedAt: new Date().toISOString(),
        },
      ],
      meta: { requestId: 'req-1' },
    });

    renderGuidance(<GuidanceGlossaryPage />);
    expect(await screen.findByText('AMC (Annual Maintenance Contract)')).toBeTruthy();
    expect(screen.getByText('વાર્ષિક જાળવણી કરાર (AMC)')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Showing EN \+ ગુજરાતી/i }));
    expect(screen.queryByText('વાર્ષિક જાળવણી કરાર (AMC)')).toBeNull();
  });
});
