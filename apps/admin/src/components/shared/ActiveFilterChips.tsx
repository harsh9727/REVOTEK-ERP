import { X } from 'lucide-react';
import type { ActiveFilterChipItem } from './filter-types';

export interface ActiveFilterChipsProps {
  chips: ActiveFilterChipItem[];
  onRemoveChip: (chip: ActiveFilterChipItem) => void;
  onClearAll: () => void;
}

export function ActiveFilterChips({ chips, onRemoveChip, onClearAll }: ActiveFilterChipsProps) {
  if (chips.length === 0) {
    return null;
  }

  return (
    <div
      className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5"
      aria-label="Active filters"
    >
      <span className="mr-1 text-xs font-medium text-muted-foreground">Active filters:</span>
      {chips.map((chip) => (
        <span
          key={chip.id}
          className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
        >
          <span>
            {chip.label}: <strong className="font-semibold">{chip.displayValue}</strong>
          </span>
          <button
            type="button"
            onClick={() => onRemoveChip(chip)}
            aria-label={`Remove ${chip.label}: ${chip.displayValue} filter`}
            className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-primary/80 transition-colors hover:bg-primary hover:text-primary-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <X className="h-3 w-3" aria-hidden="true" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="ml-1 rounded px-2 py-0.5 text-xs font-medium text-muted-foreground underline-offset-2 transition-colors hover:bg-accent hover:text-foreground hover:underline"
      >
        Clear All
      </button>
    </div>
  );
}
