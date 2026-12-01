import * as React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/useDebounce';
import { cn } from '@/lib/utils';

export interface DataTableSearchProps {
  value: string;
  onDebouncedChange: (value: string) => void;
  debounceMs?: number;
  placeholder?: string;
  isFetching?: boolean;
  className?: string;
}

export function DataTableSearch({
  value,
  onDebouncedChange,
  debounceMs = 400,
  placeholder = 'Search records...',
  isFetching = false,
  className,
}: DataTableSearchProps) {
  const [localValue, setLocalValue] = React.useState(value);
  const lastEmittedRef = React.useRef(value);
  const prevValuePropRef = React.useRef(value);
  const onDebouncedChangeRef = React.useRef(onDebouncedChange);
  onDebouncedChangeRef.current = onDebouncedChange;
  const debouncedValue = useDebounce(localValue, debounceMs);

  // Sync only genuine external prop changes (e.g. Clear All / programmatic reset)
  React.useEffect(() => {
    if (value !== prevValuePropRef.current) {
      prevValuePropRef.current = value;
      if (value !== lastEmittedRef.current) {
        lastEmittedRef.current = value;
        setLocalValue(value);
      }
    }
  }, [value]);

  // Emit debounced value only when settled (matches localValue) and actually changed
  React.useEffect(() => {
    if (debouncedValue === localValue && debouncedValue !== lastEmittedRef.current) {
      lastEmittedRef.current = debouncedValue;
      onDebouncedChangeRef.current(debouncedValue);
    }
  }, [debouncedValue, localValue]);

  const handleClear = () => {
    setLocalValue('');
    if (lastEmittedRef.current !== '' || value !== '') {
      lastEmittedRef.current = '';
      onDebouncedChangeRef.current('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && localValue !== lastEmittedRef.current) {
      lastEmittedRef.current = localValue;
      onDebouncedChangeRef.current(localValue);
    }
  };

  const showPendingIndicator = isFetching || localValue !== debouncedValue;

  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        value={localValue}
        onChange={(e) => setLocalValue(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label="Search table"
        className="h-9 pl-9 pr-14"
      />
      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
        {showPendingIndicator ? (
          <Loader2
            className="h-3.5 w-3.5 animate-spin text-muted-foreground"
            aria-label="Searching"
          />
        ) : null}
        {localValue ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="rounded-sm p-0.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
