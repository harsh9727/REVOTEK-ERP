import * as React from 'react';
import { Filter, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  buildEmptyFilterValues,
  isDateRangeValue,
  validateFilterValues,
  type FilterFieldConfig,
  type FilterValuesMap,
} from './filter-types';

export interface DataTableFilterDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  configs: FilterFieldConfig[];
  appliedValues: FilterValuesMap;
  onApply: (nextValues: FilterValuesMap) => void;
}

function setPresetRange(daysBack: number): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to);
  from.setDate(to.getDate() - daysBack);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export function DataTableFilterDrawer({
  open,
  onOpenChange,
  configs,
  appliedValues,
  onApply,
}: DataTableFilterDrawerProps) {
  const [pending, setPending] = React.useState<FilterValuesMap>(() => appliedValues);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  // Sync drawer pending state to currently applied values whenever reopened or externally updated
  React.useEffect(() => {
    if (open) {
      setPending(appliedValues);
      setValidationError(null);
    }
  }, [open, appliedValues]);

  const handleResetAll = () => {
    setPending(buildEmptyFilterValues(configs));
    setValidationError(null);
  };

  const handleApply = () => {
    const err = validateFilterValues(configs, pending);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    onApply(pending);
    onOpenChange(false);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col p-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-base">
            <Filter className="h-4 w-4 text-primary" aria-hidden="true" />
            Advanced Filters
          </SheetTitle>
          <SheetDescription>Filter records using available fields.</SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {validationError ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {validationError}
            </div>
          ) : null}

          {configs.map((field) => {
            const val = pending[field.key];

            if (field.type === 'select') {
              const current = typeof val === 'string' && val ? val : 'all';
              return (
                <div key={field.key} className="space-y-1.5">
                  <Label htmlFor={`filter-${field.key}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {field.label}
                  </Label>
                  <Select
                    value={current}
                    onValueChange={(nextVal) =>
                      setPending((prev) => ({ ...prev, [field.key]: nextVal }))
                    }
                  >
                    <SelectTrigger id={`filter-${field.key}`} aria-label={field.label}>
                      <SelectValue placeholder={field.allLabel ?? `All ${field.label}`} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{field.allLabel ?? `All ${field.label}`}</SelectItem>
                      {(field.options ?? []).map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              );
            }

            if (field.type === 'multi_select') {
              const selected = Array.isArray(val) ? val : [];
              return (
                <div key={field.key} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {field.label}
                    </Label>
                    {selected.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setPending((prev) => ({ ...prev, [field.key]: [] }))}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Clear ({selected.length})
                      </button>
                    ) : null}
                  </div>
                  <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-md border border-border bg-muted/20 p-2.5">
                    {(field.options ?? []).length === 0 ? (
                      <p className="text-xs text-muted-foreground">No options loaded</p>
                    ) : (
                      (field.options ?? []).map((opt) => {
                        const checked = selected.includes(opt.value);
                        return (
                          <label
                            key={opt.value}
                            className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent/50"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(c) => {
                                const isChecked = Boolean(c);
                                setPending((prev) => {
                                  const prevArr = Array.isArray(prev[field.key])
                                    ? (prev[field.key] as string[])
                                    : [];
                                  const nextArr = isChecked
                                    ? Array.from(new Set([...prevArr, opt.value]))
                                    : prevArr.filter((v) => v !== opt.value);
                                  return { ...prev, [field.key]: nextArr };
                                });
                              }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            }

            if (field.type === 'date_range') {
              const range = isDateRangeValue(val) ? val : { from: '', to: '' };
              return (
                <div key={field.key} className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {field.label}
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor={`filter-${field.key}-from`} className="text-xs text-muted-foreground">
                        From Date
                      </Label>
                      <Input
                        id={`filter-${field.key}-from`}
                        type="date"
                        aria-label={`${field.label} from date`}
                        value={range.from}
                        onChange={(e) => {
                          setValidationError(null);
                          setPending((prev) => ({
                            ...prev,
                            [field.key]: { from: e.target.value, to: range.to },
                          }));
                        }}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`filter-${field.key}-to`} className="text-xs text-muted-foreground">
                        To Date
                      </Label>
                      <Input
                        id={`filter-${field.key}-to`}
                        type="date"
                        aria-label={`${field.label} to date`}
                        value={range.to}
                        onChange={(e) => {
                          setValidationError(null);
                          setPending((prev) => ({
                            ...prev,
                            [field.key]: { from: range.from, to: e.target.value },
                          }));
                        }}
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPending((prev) => ({ ...prev, [field.key]: setPresetRange(7) }))
                      }
                      className="rounded border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      Last 7 days
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPending((prev) => ({ ...prev, [field.key]: setPresetRange(30) }))
                      }
                      className="rounded border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      Last 30 days
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const year = new Date().getFullYear();
                        setPending((prev) => ({
                          ...prev,
                          [field.key]: { from: `${year}-01-01`, to: new Date().toISOString().slice(0, 10) },
                        }));
                      }}
                      className="rounded border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      This Year
                    </button>
                  </div>
                </div>
              );
            }

            if (field.type === 'boolean') {
              const current = val === true || val === 'true' ? 'true' : val === false || val === 'false' ? 'false' : 'all';
              return (
                <div key={field.key} className="space-y-1.5">
                  <Label htmlFor={`filter-${field.key}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {field.label}
                  </Label>
                  <Select
                    value={current}
                    onValueChange={(nextVal) =>
                      setPending((prev) => ({ ...prev, [field.key]: nextVal }))
                    }
                  >
                    <SelectTrigger id={`filter-${field.key}`} aria-label={field.label}>
                      <SelectValue placeholder={field.allLabel ?? 'All'} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{field.allLabel ?? 'All'}</SelectItem>
                      <SelectItem value="true">Yes</SelectItem>
                      <SelectItem value="false">No</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              );
            }

            return (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={`filter-${field.key}`} className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {field.label}
                </Label>
                <Input
                  id={`filter-${field.key}`}
                  value={typeof val === 'string' ? val : ''}
                  placeholder={field.placeholder ?? `Filter by ${field.label.toLowerCase()}...`}
                  onChange={(e) =>
                    setPending((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                />
              </div>
            );
          })}
        </div>

        <SheetFooter>
          <Button type="button" variant="outline" onClick={handleResetAll}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset All
          </Button>
          <Button type="button" onClick={handleApply}>
            Apply Filters
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
