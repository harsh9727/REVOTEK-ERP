import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Languages, Search } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { guidanceApi } from './guidance.api';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function GuidanceGlossaryPage() {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = React.useState(searchParams.get('search') ?? '');
  const [letter, setLetter] = React.useState('');
  const [showGujarati, setShowGujarati] = React.useState(true);

  const glossaryQuery = useQuery({
    queryKey: ['guidance', 'glossary', search, letter],
    queryFn: () =>
      guidanceApi.listGlossary({
        search: search.trim() || undefined,
        letter: letter || undefined,
        page: 1,
        pageSize: 100,
      }),
  });

  if (glossaryQuery.isLoading) return <PageLoadingState rows={6} />;
  if (glossaryQuery.isError || !glossaryQuery.data) {
    return (
      <ErrorState
        message="Unable to load ERP Glossary."
        onRetry={() => glossaryQuery.refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <BookOpen className="h-6 w-6 text-primary" /> Bilingual ERP Glossary (English + ગુજરાતી)
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Clear business definitions of elevator service, procurement, accounting, payroll, and RBAC terms in English and Gujarati.
          </p>
        </div>
        <Button variant="outline" onClick={() => setShowGujarati((v) => !v)}>
          <Languages className="mr-1.5 h-4 w-4" />
          {showGujarati ? 'Showing EN + ગુજરાતી' : 'English Only'}
        </Button>
      </div>

      <div className="space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search English or Gujarati term (e.g. AMC, GRN, લિફ્ટ)..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant={letter === '' ? 'default' : 'outline'}
            onClick={() => setLetter('')}
            className="h-7 px-2 text-xs"
          >
            All
          </Button>
          {LETTERS.map((ltr) => (
            <Button
              key={ltr}
              size="sm"
              variant={letter === ltr ? 'default' : 'ghost'}
              onClick={() => setLetter(ltr === letter ? '' : ltr)}
              className="h-7 w-7 p-0 text-xs"
            >
              {ltr}
            </Button>
          ))}
        </div>
      </div>

      {glossaryQuery.data.items.length === 0 ? (
        <EmptyState
          title="No glossary terms match"
          description="Try clearing the letter filter or searching a different keyword."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {glossaryQuery.data.items.map((item) => (
            <Card key={item.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-base">{item.term}</CardTitle>
                  {item.moduleName && <Badge variant="secondary">{item.moduleName}</Badge>}
                </div>
                {showGujarati && item.gujaratiTerm && (
                  <p className="text-sm font-semibold text-primary">{item.gujaratiTerm}</p>
                )}
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <p>{item.shortDefinition}</p>
                {showGujarati && item.gujaratiExplanation && (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-xs">
                    <span className="font-semibold text-primary">ગુજરાતી અર્થ: </span>
                    {item.gujaratiExplanation}
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Business Usage in Revotek: </span>
                  {item.businessMeaning}
                </p>
                {item.relatedTerms.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {item.relatedTerms.map((rt) => (
                      <Badge key={rt} variant="outline" className="text-[10px]">
                        {rt}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
