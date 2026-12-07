import * as React from 'react';
import {
  GUIDANCE_BOOK_CHAPTERS,
  GUIDANCE_BOOK_META,
  getGuidanceChapterById,
  type GuidanceConnectionDirection,
  type GuidanceModuleChapter,
} from '@revotek/shared';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileDown,
  FileText,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Lock,
  Package,
  Printer,
  Search,
  Shield,
  ShoppingCart,
  Sparkles,
  Target,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiGetBlob } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/permissions';
import { saveBlobDownload } from '@/lib/export/table-export';
import { cn } from '@/lib/utils';

const MODULE_ICON_MAP: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  hr: Users,
  payroll: Wallet,
  tasks: ClipboardCheck,
  crm: Target,
  customers: Building2,
  documents: FileText,
  amc: Wrench,
  inventory: Package,
  purchases: ShoppingCart,
  finance: IndianRupee,
  notifications: Bell,
  reports: BarChart3,
  administration: Shield,
};

function getConnectionDirectionMeta(direction: GuidanceConnectionDirection): {
  label: string;
  badgeVariant: 'default' | 'secondary' | 'outline' | 'success';
  icon: LucideIcon;
} {
  if (direction === 'inbound') {
    return {
      label: 'Receives Data From',
      badgeVariant: 'secondary',
      icon: ArrowDownLeft,
    };
  }
  if (direction === 'outbound') {
    return {
      label: 'Feeds Data Into',
      badgeVariant: 'success',
      icon: ArrowUpRight,
    };
  }
  return {
    label: 'Two-Way Sync',
    badgeVariant: 'default',
    icon: ArrowLeftRight,
  };
}

function buildChapterMarkdown(chapters: GuidanceModuleChapter[]): string {
  const isFullBook = chapters.length > 1;
  const lines: string[] = [];

  if (isFullBook) {
    lines.push(`# ${GUIDANCE_BOOK_META.bookTitle}`);
    lines.push(`> ${GUIDANCE_BOOK_META.bookSubtitle} (${GUIDANCE_BOOK_META.version})`);
    lines.push('');
    lines.push('## Table of Contents');
    for (const ch of chapters) {
      lines.push(`- Chapter ${ch.chapterNumber}: ${ch.title} — ${ch.tagline}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  for (const ch of chapters) {
    lines.push(`## Chapter ${ch.chapterNumber}: ${ch.title}`);
    lines.push(`*${ch.tagline}*`);
    lines.push('');
    lines.push('### 1. Module Overview');
    lines.push(ch.overview);
    lines.push('');
    lines.push('### 2. How It Works');
    for (const para of ch.howItWorks) {
      lines.push(`- ${para}`);
    }
    lines.push('');
    lines.push('### 3. End-to-End Operational Flow');
    for (const step of ch.workflowSteps) {
      lines.push(
        `${step.stepNumber}. **${step.title}** _(${step.actorRole})_: ${step.description} -> **Output:** ${step.output}`,
      );
    }
    lines.push('');
    lines.push('### 4. Connected Modules');
    for (const conn of ch.connections) {
      lines.push(
        `- **${conn.targetModuleTitle}** [${conn.direction.toUpperCase()} — ${conn.relationLabel}]: ${conn.details}`,
      );
    }
    lines.push('');
    lines.push('### 5. Key Screens & Permissions');
    for (const scr of ch.screens) {
      lines.push(
        `- **${scr.label}** (\`${scr.path}\`): ${scr.purpose}${scr.permission ? ` *(Permission: \`${scr.permission}\`)*` : ''}`,
      );
    }
    lines.push('');
    lines.push('### 6. Roles & Best Practices');
    for (const role of ch.roles) {
      lines.push(`- **${role.role}**: ${role.responsibilities}`);
    }
    for (const tip of ch.bestPractices) {
      lines.push(`- Tip: ${tip}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n');
}

export function GuidanceBookPage() {
  const { hasPermission } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [downloadingTarget, setDownloadingTarget] = React.useState<'chapter' | 'book' | null>(null);

  const requestedModule = searchParams.get('module');
  const filteredChapters = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GUIDANCE_BOOK_CHAPTERS;
    return GUIDANCE_BOOK_CHAPTERS.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        ch.shortLabel.toLowerCase().includes(q) ||
        ch.tagline.toLowerCase().includes(q) ||
        ch.overview.toLowerCase().includes(q) ||
        ch.connections.some(
          (conn) =>
            conn.targetModuleTitle.toLowerCase().includes(q) ||
            conn.details.toLowerCase().includes(q),
        ) ||
        ch.screens.some((s) => s.label.toLowerCase().includes(q)),
    );
  }, [searchQuery]);

  const activeChapter = React.useMemo(() => {
    if (requestedModule) {
      const matched = filteredChapters.find((c) => c.id === requestedModule);
      if (matched) return matched;
    }
    return filteredChapters[0] ?? getGuidanceChapterById(requestedModule);
  }, [filteredChapters, requestedModule]);

  const activeIndex = GUIDANCE_BOOK_CHAPTERS.findIndex((c) => c.id === activeChapter.id);
  const previousChapter = activeIndex > 0 ? GUIDANCE_BOOK_CHAPTERS[activeIndex - 1] : null;
  const nextChapter =
    activeIndex >= 0 && activeIndex < GUIDANCE_BOOK_CHAPTERS.length - 1
      ? GUIDANCE_BOOK_CHAPTERS[activeIndex + 1]
      : null;

  const selectModuleTab = (moduleId: string) => {
    setSearchParams({ module: moduleId });
  };

  const handleDownloadPdf = async (scope: 'chapter' | 'book') => {
    try {
      setDownloadingTarget(scope);
      const moduleParam = scope === 'chapter' ? activeChapter.id : 'all';
      const result = await apiGetBlob(
        `/guidance/download/pdf?moduleId=${encodeURIComponent(moduleParam)}`,
      );
      const fallbackFilename =
        scope === 'chapter'
          ? `Revotek-ERP-Guide-${activeChapter.shortLabel.replace(/[^a-z0-9]+/gi, '-')}.pdf`
          : 'Revotek-ERP-Complete-Reference-Book.pdf';
      const filename = result.filename ?? fallbackFilename;
      saveBlobDownload(result.blob, filename);
      toast.success(
        scope === 'chapter' ? 'Module guide downloaded' : 'Complete ERP book downloaded',
        `Saved ${filename}`,
      );
    } catch (err) {
      toast.error(
        'PDF download failed',
        err instanceof Error ? err.message : 'Unable to generate guidance PDF.',
      );
    } finally {
      setDownloadingTarget(null);
    }
  };

  const handleDownloadMarkdown = (scope: 'chapter' | 'book') => {
    const chapters = scope === 'chapter' ? [activeChapter] : GUIDANCE_BOOK_CHAPTERS;
    const content = buildChapterMarkdown(chapters);
    const filename =
      scope === 'chapter'
        ? `Revotek-ERP-Guide-${activeChapter.shortLabel.replace(/[^a-z0-9]+/gi, '-')}.md`
        : 'Revotek-ERP-Complete-Reference-Book.md';
    saveBlobDownload(new Blob([content], { type: 'text/markdown;charset=utf-8' }), filename);
    toast.success('Markdown guide downloaded', `Saved ${filename}`);
  };

  const ActiveIcon = MODULE_ICON_MAP[activeChapter.id] ?? BookOpen;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Revotek ERP — Reference Book"
        description="Explore every ERP module chapter by tab: understand how it works, its end-to-end flow, cross-module connections, and download guides offline."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={downloadingTarget !== null}
              onClick={() => void handleDownloadPdf('chapter')}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {downloadingTarget === 'chapter'
                ? 'Generating PDF...'
                : `Download ${activeChapter.shortLabel} (PDF)`}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={downloadingTarget !== null}
              onClick={() => void handleDownloadPdf('book')}
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              {downloadingTarget === 'book' ? 'Generating Book...' : 'Download Full Book (PDF)'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleDownloadMarkdown('chapter')}
              title="Download active chapter as Markdown"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              .MD
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => window.print()}
              title="Print current chapter"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        }
      />

      {/* Search + Book Tabs Navigation Bar */}
      <Card className="border-slate-200/90 shadow-sm print:hidden">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search modules, workflows, connected modules, or screens..."
                aria-label="Search guidance modules"
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <BookOpen className="h-4 w-4 text-[#123B70]" aria-hidden="true" />
              <span>
                Showing{' '}
                <strong className="text-slate-800">{filteredChapters.length}</strong> of{' '}
                <strong className="text-slate-800">{GUIDANCE_BOOK_CHAPTERS.length}</strong> module
                chapters
              </span>
            </div>
          </div>

          {/* Module Tabs */}
          <div
            role="tablist"
            aria-label="ERP Module Chapters"
            className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3"
          >
            {filteredChapters.length === 0 ? (
              <p className="py-2 text-xs text-slate-500">
                No chapters matched &ldquo;{searchQuery.trim()}&rdquo;. Clear search to view all
                modules.
              </p>
            ) : (
              filteredChapters.map((chapter) => {
                const Icon = MODULE_ICON_MAP[chapter.id] ?? BookOpen;
                const isSelected = chapter.id === activeChapter.id;
                return (
                  <button
                    key={chapter.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => selectModuleTab(chapter.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                      isSelected
                        ? 'border-[#123B70] bg-[#123B70] text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-[#123B70]/40 hover:bg-blue-50/60 hover:text-[#123B70]',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="opacity-75">{chapter.chapterNumber}.</span>
                    <span>{chapter.shortLabel}</span>
                  </button>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {/* Book Reading Layout */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        {/* Left Book Spine / Chapter Outline */}
        <aside className="hidden w-64 shrink-0 space-y-4 xl:sticky xl:top-4 xl:block print:hidden">
          <Card className="overflow-hidden border-slate-200 shadow-sm">
            <div className="bg-[#123B70] px-4 py-3 text-white">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                {GUIDANCE_BOOK_META.version}
              </p>
              <p className="mt-0.5 text-sm font-bold">Chapter Outline</p>
            </div>
            <CardContent className="space-y-1 p-3 text-xs">
              <a
                href="#chapter-overview"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                1. Module Overview
              </a>
              <a
                href="#chapter-how-it-works"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                2. How It Works
              </a>
              <a
                href="#chapter-workflow"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                3. Operational Flow ({activeChapter.workflowSteps.length} steps)
              </a>
              <a
                href="#chapter-connections"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                4. Connected Modules ({activeChapter.connections.length})
              </a>
              <a
                href="#chapter-screens"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                5. Key Screens & Access
              </a>
              <a
                href="#chapter-practices"
                className="block rounded-md px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100 hover:text-[#123B70]"
              >
                6. Roles & Best Practices
              </a>
            </CardContent>
          </Card>

          <Card className="border-slate-200 bg-slate-50/70 shadow-sm">
            <CardContent className="space-y-2 p-4 text-xs">
              <p className="font-semibold text-[#123B70]">Offline Book Downloads</p>
              <p className="text-slate-600">
                Save just this chapter or download the entire {GUIDANCE_BOOK_CHAPTERS.length}
                -chapter ERP manual.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={() => handleDownloadMarkdown('book')}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Full Book Markdown (.md)
              </Button>
            </CardContent>
          </Card>
        </aside>

        {/* Main Open Book Sheet */}
        <article
          role="tabpanel"
          aria-label={activeChapter.title}
          className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm"
        >
          {/* Chapter Masthead */}
          <div className="border-b border-slate-200 bg-gradient-to-r from-[#123B70] via-[#174684] to-[#1E56A0] px-6 py-7 text-white sm:px-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-100">
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  Chapter {activeChapter.chapterNumber} of {GUIDANCE_BOOK_CHAPTERS.length}
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                    <ActiveIcon className="h-6 w-6 text-white" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight">{activeChapter.title}</h2>
                    <p className="text-sm text-blue-100">{activeChapter.tagline}</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20">
                  {activeChapter.workflowSteps.length} Flow Steps
                </span>
                <span className="rounded-lg bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20">
                  {activeChapter.connections.length} Connections
                </span>
                <span className="rounded-lg bg-white/10 px-3 py-1.5 font-medium ring-1 ring-white/20">
                  {activeChapter.screens.length} Screens
                </span>
              </div>
            </div>
          </div>

          {/* Book Body Sections */}
          <div className="space-y-8 p-6 sm:p-8">
            {/* 1. Overview */}
            <section id="chapter-overview" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#123B70]/10 text-xs font-bold text-[#123B70]">
                  1
                </span>
                <h3 className="text-base font-bold text-[#123B70]">Module Overview</h3>
              </div>
              <p className="leading-relaxed text-sm text-slate-700">{activeChapter.overview}</p>
            </section>

            {/* 2. How It Works */}
            <section id="chapter-how-it-works" className="space-y-3">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#123B70]/10 text-xs font-bold text-[#123B70]">
                  2
                </span>
                <h3 className="text-base font-bold text-[#123B70]">How This Module Works</h3>
              </div>
              <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 sm:p-5">
                {activeChapter.howItWorks.map((paragraph, idx) => (
                  <p key={idx} className="leading-relaxed text-sm text-slate-700">
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>

            {/* 3. End-to-End Flow */}
            <section id="chapter-workflow" className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#123B70]/10 text-xs font-bold text-[#123B70]">
                    3
                  </span>
                  <h3 className="text-base font-bold text-[#123B70]">
                    End-to-End Operational Flow
                  </h3>
                </div>
                <span className="text-xs font-medium text-slate-500">Step-by-step lifecycle</span>
              </div>

              <div className="space-y-3">
                {activeChapter.workflowSteps.map((step, idx) => (
                  <div
                    key={step.stepNumber}
                    className="relative flex gap-4 rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-col items-center">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#123B70] text-xs font-bold text-white">
                        {step.stepNumber}
                      </div>
                      {idx < activeChapter.workflowSteps.length - 1 ? (
                        <div className="mt-1.5 h-full w-0.5 bg-blue-100" aria-hidden="true" />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-900">{step.title}</h4>
                        <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-800">
                          {step.actorRole}
                        </Badge>
                      </div>
                      <p className="text-sm text-slate-600">{step.description}</p>
                      <div className="flex items-start gap-1.5 pt-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Outcome: {step.output}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* 4. Cross-Module Connections */}
            <section id="chapter-connections" className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#123B70]/10 text-xs font-bold text-[#123B70]">
                    4
                  </span>
                  <h3 className="text-base font-bold text-[#123B70]">
                    Connected Modules & Data Flow
                  </h3>
                </div>
                <span className="text-xs font-medium text-slate-500">
                  Click any connection to open its chapter
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {activeChapter.connections.map((conn) => {
                  const dirMeta = getConnectionDirectionMeta(conn.direction);
                  const DirIcon = dirMeta.icon;
                  const targetExists = GUIDANCE_BOOK_CHAPTERS.some(
                    (c) => c.id === conn.targetModuleId,
                  );

                  return (
                    <div
                      key={`${conn.targetModuleId}-${conn.relationLabel}`}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/40 p-4 transition-colors hover:border-blue-300 hover:bg-blue-50/30"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Layers className="h-4 w-4 text-[#123B70]" aria-hidden="true" />
                            <span className="text-sm font-bold text-slate-900">
                              {conn.targetModuleTitle}
                            </span>
                          </div>
                          <Badge variant={dirMeta.badgeVariant} className="gap-1 text-[10px]">
                            <DirIcon className="h-3 w-3" aria-hidden="true" />
                            {dirMeta.label}
                          </Badge>
                        </div>
                        <p className="text-xs font-semibold text-[#123B70]">{conn.relationLabel}</p>
                        <p className="text-xs leading-relaxed text-slate-600">{conn.details}</p>
                      </div>

                      {targetExists ? (
                        <div className="border-t border-slate-200/70 pt-2 print:hidden">
                          <button
                            type="button"
                            onClick={() => selectModuleTab(conn.targetModuleId)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#123B70] hover:underline"
                          >
                            Read {conn.targetModuleTitle} Chapter
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 5. Key Screens & Access */}
            <section id="chapter-screens" className="space-y-4">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#123B70]/10 text-xs font-bold text-[#123B70]">
                  5
                </span>
                <h3 className="text-base font-bold text-[#123B70]">
                  Key Screens, Features & Access
                </h3>
              </div>

              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {activeChapter.screens.map((scr) => {
                  const canOpen = !scr.permission || hasPermission(scr.permission);
                  return (
                    <div
                      key={scr.path}
                      className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">{scr.label}</span>
                          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                            {scr.path}
                          </code>
                          {scr.permission ? (
                            <Badge variant="outline" className="text-[10px]">
                              {scr.permission}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="text-xs text-slate-600">{scr.purpose}</p>
                      </div>

                      <div className="shrink-0 print:hidden">
                        {canOpen ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => navigate(scr.path)}
                          >
                            Open Screen
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-500">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Role Restricted
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 6. Roles & Best Practices */}
            <section id="chapter-practices" className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-slate-200/90 bg-slate-50/50 p-4">
                <h3 className="text-sm font-bold text-[#123B70]">Key Module Roles</h3>
                <ul className="space-y-2.5 text-xs text-slate-700">
                  {activeChapter.roles.map((r) => (
                    <li key={r.role} className="space-y-0.5">
                      <p className="font-semibold text-slate-900">{r.role}</p>
                      <p className="text-slate-600">{r.responsibilities}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3 rounded-xl border border-blue-200/70 bg-blue-50/35 p-4">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#123B70]" aria-hidden="true" />
                  <h3 className="text-sm font-bold text-[#123B70]">Operational Best Practices</h3>
                </div>
                <ul className="space-y-2 text-xs text-slate-700">
                  {activeChapter.bestPractices.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </div>

          {/* Book Footer Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4 sm:px-8 print:hidden">
            <div>
              {previousChapter ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectModuleTab(previousChapter.id)}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Ch. {previousChapter.chapterNumber}: {previousChapter.shortLabel}
                </Button>
              ) : (
                <span className="text-xs text-slate-400">Start of Reference Book</span>
              )}
            </div>

            <span className="text-xs font-medium text-slate-500">
              Chapter {activeChapter.chapterNumber} / {GUIDANCE_BOOK_CHAPTERS.length}
            </span>

            <div>
              {nextChapter ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => selectModuleTab(nextChapter.id)}
                >
                  Ch. {nextChapter.chapterNumber}: {nextChapter.shortLabel}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <span className="text-xs text-slate-400">End of Reference Book</span>
              )}
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
