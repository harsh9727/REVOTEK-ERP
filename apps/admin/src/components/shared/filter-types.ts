export type FilterFieldType = 'select' | 'multi_select' | 'date_range' | 'text' | 'boolean';

export interface FilterOption {
  label: string;
  value: string;
}

export interface DateRangeValue {
  from: string;
  to: string;
}

export type FilterValue = string | string[] | DateRangeValue | boolean | undefined;

export type FilterValuesMap = Record<string, FilterValue>;

export interface FilterFieldConfig {
  key: string;
  label: string;
  type: FilterFieldType;
  options?: FilterOption[];
  placeholder?: string;
  allLabel?: string;
  isLoading?: boolean;
  /** Default value when reset (defaults to 'all' / [] / { from: '', to: '' } / '' / undefined). */
  defaultValue?: FilterValue;
  /** Optional explicit client-side predicate when DataTable handles client-side filtering. */
  matchRow?: (row: unknown, value: FilterValue) => boolean;
}

export interface ActiveFilterChipItem {
  id: string;
  key: string;
  label: string;
  displayValue: string;
  optionValue?: string;
}

export function isDateRangeValue(val: FilterValue): val is DateRangeValue {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val) && ('from' in val || 'to' in val));
}

export function buildEmptyFilterValues(configs: FilterFieldConfig[]): FilterValuesMap {
  const next: FilterValuesMap = {};
  for (const field of configs) {
    if (field.defaultValue !== undefined) {
      next[field.key] = field.defaultValue;
    } else if (field.type === 'multi_select') {
      next[field.key] = [];
    } else if (field.type === 'date_range') {
      next[field.key] = { from: '', to: '' };
    } else if (field.type === 'select') {
      next[field.key] = 'all';
    } else if (field.type === 'boolean') {
      next[field.key] = 'all';
    } else {
      next[field.key] = '';
    }
  }
  return next;
}

export function buildActiveFilterChips(
  configs: FilterFieldConfig[],
  values: FilterValuesMap,
): ActiveFilterChipItem[] {
  const chips: ActiveFilterChipItem[] = [];
  const seen = new Set<string>();

  for (const field of configs) {
    const val = values[field.key];
    if (val === undefined || val === null) continue;

    if (field.type === 'select') {
      const str = String(val).trim();
      if (!str || str === 'all') continue;
      const label = field.options?.find((o) => o.value === str)?.label ?? str;
      const chipId = `${field.key}:${str}`;
      if (seen.has(chipId)) continue;
      seen.add(chipId);
      chips.push({ id: chipId, key: field.key, label: field.label, displayValue: label, optionValue: str });
      continue;
    }

    if (field.type === 'multi_select' && Array.isArray(val)) {
      for (const item of val) {
        const str = String(item).trim();
        if (!str || str === 'all') continue;
        const label = field.options?.find((o) => o.value === str)?.label ?? str;
        const chipId = `${field.key}:${str}`;
        if (seen.has(chipId)) continue;
        seen.add(chipId);
        chips.push({
          id: chipId,
          key: field.key,
          label: field.label,
          displayValue: label,
          optionValue: str,
        });
      }
      continue;
    }

    if (field.type === 'date_range' && isDateRangeValue(val)) {
      const from = val.from?.trim() ?? '';
      const to = val.to?.trim() ?? '';
      if (!from && !to) continue;
      const displayValue =
        from && to ? `${from} to ${to}` : from ? `From ${from}` : `Until ${to}`;
      const chipId = `${field.key}:${from}-${to}`;
      if (seen.has(chipId)) continue;
      seen.add(chipId);
      chips.push({ id: chipId, key: field.key, label: field.label, displayValue });
      continue;
    }

    if (field.type === 'boolean') {
      if (val === 'all' || val === '') continue;
      const boolStr = val === true || val === 'true' ? 'Yes' : val === false || val === 'false' ? 'No' : '';
      if (!boolStr) continue;
      const chipId = `${field.key}:${boolStr}`;
      if (seen.has(chipId)) continue;
      seen.add(chipId);
      chips.push({ id: chipId, key: field.key, label: field.label, displayValue: boolStr });
      continue;
    }

    if (field.type === 'text') {
      const str = String(val).trim();
      if (!str) continue;
      const chipId = `${field.key}:${str}`;
      if (seen.has(chipId)) continue;
      seen.add(chipId);
      chips.push({ id: chipId, key: field.key, label: field.label, displayValue: str });
    }
  }

  return chips;
}

export function removeFilterChipValue(
  configs: FilterFieldConfig[],
  values: FilterValuesMap,
  chip: ActiveFilterChipItem,
): FilterValuesMap {
  const field = configs.find((c) => c.key === chip.key);
  if (!field) return values;
  const next: FilterValuesMap = { ...values };

  if (field.type === 'multi_select') {
    const current = Array.isArray(next[field.key]) ? (next[field.key] as string[]) : [];
    next[field.key] = current.filter((v) => v !== chip.optionValue);
  } else if (field.type === 'date_range') {
    next[field.key] = { from: '', to: '' };
  } else if (field.type === 'select' || field.type === 'boolean') {
    next[field.key] = 'all';
  } else {
    next[field.key] = '';
  }

  return next;
}

export function validateFilterValues(
  configs: FilterFieldConfig[],
  values: FilterValuesMap,
): string | null {
  for (const field of configs) {
    if (field.type === 'date_range') {
      const val = values[field.key];
      if (isDateRangeValue(val) && val.from && val.to && val.from > val.to) {
        return `${field.label}: "From Date" cannot be after "To Date".`;
      }
    }
  }
  return null;
}
