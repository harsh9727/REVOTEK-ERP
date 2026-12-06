import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HelpCircle, Search, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, PageLoadingState } from '@/components/shared/StateViews';
import { useToast } from '@/components/shared/ToastProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { guidanceApi } from './guidance.api';

export function GuidanceFaqsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = React.useState(searchParams.get('search') ?? '');
  const [moduleSlug, setModuleSlug] = React.useState(searchParams.get('moduleSlug') ?? 'all');

  const modulesQuery = useQuery({
    queryKey: ['guidance', 'modules'],
    queryFn: guidanceApi.listModules,
  });

  const faqsQuery = useQuery({
    queryKey: ['guidance', 'faqs', moduleSlug, search],
    queryFn: () =>
      guidanceApi.listFaqs({
        entryKind: 'faq',
        moduleSlug: moduleSlug !== 'all' ? moduleSlug : undefined,
        search: search.trim() || undefined,
        page: 1,
        pageSize: 100,
      }),
  });

  const feedbackMutation = useMutation({
    mutationFn: (vars: { id: string; isHelpful: boolean }) =>
      guidanceApi.submitFeedback({
        targetType: 'faq',
        targetId: vars.id,
        isHelpful: vars.isHelpful,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guidance', 'faqs'] });
      toast({ title: 'Feedback recorded' });
    },
  });

  if (faqsQuery.isLoading) return <PageLoadingState rows={5} />;
  if (faqsQuery.isError || !faqsQuery.data) {
    return <ErrorState message="Unable to load FAQs." onRetry={() => faqsQuery.refetch()} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <HelpCircle className="h-6 w-6 text-primary" /> Frequently Asked Questions (FAQs)
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Direct operational answers to common ERP questions across Billing, AMC, Sites, Customers & Permissions.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search question or keyword..."
            className="pl-9"
          />
        </div>
        <Select value={moduleSlug} onValueChange={setModuleSlug}>
          <SelectTrigger className="w-full sm:w-64">
            <SelectValue placeholder="All Modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Modules</SelectItem>
            {(modulesQuery.data ?? []).map((m) => (
              <SelectItem key={m.slug} value={m.slug}>
                {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {faqsQuery.data.items.length === 0 ? (
        <EmptyState title="No FAQs match your search" description="Try another keyword or clear module filter." />
      ) : (
        <div className="space-y-4">
          {faqsQuery.data.items.map((faq) => (
            <Card key={faq.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{faq.moduleName ?? 'General ERP'}</Badge>
                  <Badge variant="outline">{faq.category}</Badge>
                  {faq.requiredPermissionCode && (
                    <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]">
                      {faq.requiredPermissionCode}
                    </code>
                  )}
                </div>
                <CardTitle className="mt-2 text-base">{faq.questionOrProblem}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm leading-relaxed text-foreground/90">
                  {faq.answerOrResolution}
                </p>
                <div className="flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>
                    {faq.helpfulCount} found helpful · {faq.notHelpfulCount} unhelpful
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => feedbackMutation.mutate({ id: faq.id, isHelpful: true })}
                    >
                      <ThumbsUp className="mr-1 h-3.5 w-3.5" /> Helpful
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => feedbackMutation.mutate({ id: faq.id, isHelpful: false })}
                    >
                      <ThumbsDown className="mr-1 h-3.5 w-3.5" /> Not Helpful
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
