import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  FileCode2,
  GitBranch,
  HelpCircle,
  Layers,
  Search,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/useDebounce';
import { guidanceApi } from '../guidance.api';

const ENTITY_ICONS: Record<string, React.ReactNode> = {
  module: <Layers className="h-4 w-4 text-primary" />,
  article: <BookOpen className="h-4 w-4 text-sky-600" />,
  field: <FileCode2 className="h-4 w-4 text-emerald-600" />,
  feature: <Sparkles className="h-4 w-4 text-indigo-600" />,
  workflow: <GitBranch className="h-4 w-4 text-violet-600" />,
  faq: <HelpCircle className="h-4 w-4 text-amber-600" />,
  troubleshooting: <Wrench className="h-4 w-4 text-rose-600" />,
  glossary: <BookOpen className="h-4 w-4 text-teal-600" />,
};

export function GuidanceSearchBar({
  placeholder = 'Search any module, guide, field name (e.g. endDate), error, workflow, or Gujarati term...',
  moduleSlug,
  className = '',
}: {
  placeholder?: string;
  moduleSlug?: string;
  className?: string;
}) {
  const navigate = useNavigate();
  const [term, setTerm] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const debounced = useDebounce(term.trim(), 320);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchQuery = useQuery({
    queryKey: ['guidance', 'search', debounced, moduleSlug],
    queryFn: () =>
      guidanceApi.searchAll({
        q: debounced,
        type: 'all',
        moduleSlug,
        page: 1,
        pageSize: 12,
      }),
    enabled: debounced.length >= 2,
  });

  const results = searchQuery.data?.items ?? [];

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-muted-foreground" />
        <Input
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={placeholder}
          className="h-11 rounded-xl border-border/80 bg-background pl-10 pr-10 text-sm shadow-sm focus-visible:ring-primary/40"
        />
        {term && (
          <button
            type="button"
            onClick={() => {
              setTerm('');
              setOpen(false);
            }}
            className="absolute right-3 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && debounced.length >= 2 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[420px] overflow-y-auto rounded-xl border bg-popover p-2 shadow-xl">
          {searchQuery.isLoading ? (
            <div className="px-3 py-6 text-center text-sm text-muted-foreground">
              Searching ERP documentation, field dictionary & glossary...
            </div>
          ) : results.length === 0 ? (
            <div className="px-3 py-6 text-center text-sm text-muted-foreground">
              No matches found for &ldquo;{debounced}&rdquo;. Try shorter keywords or browse by module.
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2.5 py-1 text-xs font-medium text-muted-foreground">
                <span>
                  {searchQuery.data?.pagination?.totalItems ?? results.length} matches across Guidance Center
                </span>
              </div>
              {results.map((item) => (
                <button
                  key={`${item.entityType}-${item.id}`}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate(item.routePath);
                  }}
                  className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-accent"
                >
                  <div className="mt-0.5 shrink-0">{ENTITY_ICONS[item.entityType] ?? <BookOpen className="h-4 w-4" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">{item.title}</span>
                      <Badge variant="secondary" className="shrink-0 text-[10px] uppercase">
                        {item.entityType}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{item.subtitle}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground/90">{item.snippet}</p>
                  </div>
                  <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
