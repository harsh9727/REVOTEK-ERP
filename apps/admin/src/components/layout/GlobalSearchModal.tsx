import * as React from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { type NavModule } from '@/config/navigation';

interface SearchEntry {
  id: string;
  moduleLabel: string;
  label: string;
  path: string;
}

export function GlobalSearchModal({
  open,
  onOpenChange,
  modules,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  modules: NavModule[];
}) {
  const [query, setQuery] = React.useState('');
  const navigate = useNavigate();

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (!open) {
      setQuery('');
    }
  }, [open]);

  const entries = React.useMemo<SearchEntry[]>(() => {
    const list: SearchEntry[] = [];
    for (const mod of modules) {
      for (const item of mod.items) {
        list.push({
          id: item.id,
          moduleLabel: mod.label,
          label: item.label,
          path: item.path,
        });
      }
    }
    return list;
  }, [modules]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 12);
    return entries
      .filter(
        (entry) =>
          entry.label.toLowerCase().includes(q) ||
          entry.moduleLabel.toLowerCase().includes(q) ||
          entry.path.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [entries, query]);

  const handleSelect = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl p-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Global ERP Search</DialogTitle>
        </DialogHeader>
        <div className="flex items-center border-b border-border px-4 py-3">
          <Search className="mr-3 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ERP modules and screens (e.g. Elevators, AMC, Payroll)..."
            aria-label="Global ERP search"
            autoFocus
            className="border-0 px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">
              No matching ERP modules found for &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <ul className="space-y-1">
              {filtered.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(entry.path)}
                    className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                  >
                    <div>
                      <span className="font-medium text-foreground">{entry.label}</span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {entry.moduleLabel}
                      </span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
