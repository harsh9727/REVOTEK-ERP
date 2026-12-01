import * as React from 'react';
import {
  buildActiveFilterChips,
  buildEmptyFilterValues,
  isDateRangeValue,
  removeFilterChipValue,
  type ActiveFilterChipItem,
  type FilterFieldConfig,
  type FilterValuesMap,
} from '@/components/shared/filter-types';

function readValuesFromSearchParams(
  configs: FilterFieldConfig[],
  params: URLSearchParams,
): FilterValuesMap {
  const result = buildEmptyFilterValues(configs);
  for (const field of configs) {
    if (field.type === 'multi_select') {
      const raw = params.get(`f_${field.key}`);
      if (raw) {
        result[field.key] = raw.split(',').filter(Boolean);
      }
    } else if (field.type === 'date_range') {
      const from = params.get(`f_${field.key}_from`) ?? '';
      const to = params.get(`f_${field.key}_to`) ?? '';
      if (from || to) {
        result[field.key] = { from, to };
      }
    } else {
      const raw = params.get(`f_${field.key}`);
      if (raw !== null && raw !== '') {
        result[field.key] = raw;
      }
    }
  }
  return result;
}

function writeValuesToSearchParams(
  configs: FilterFieldConfig[],
  values: FilterValuesMap,
  current: URLSearchParams,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const field of configs) {
    next.delete(`f_${field.key}`);
    next.delete(`f_${field.key}_from`);
    next.delete(`f_${field.key}_to`);

    const val = values[field.key];
    if (field.type === 'multi_select' && Array.isArray(val) && val.length > 0) {
      next.set(`f_${field.key}`, val.join(','));
    } else if (field.type === 'date_range' && isDateRangeValue(val)) {
      if (val.from) next.set(`f_${field.key}_from`, val.from);
      if (val.to) next.set(`f_${field.key}_to`, val.to);
    } else if (typeof val === 'string' && val && val !== 'all') {
      next.set(`f_${field.key}`, val);
    } else if (typeof val === 'boolean') {
      next.set(`f_${field.key}`, String(val));
    }
  }
  return next;
}

export function useDataTableFilters(options: {
  configs: FilterFieldConfig[];
  controlledValues?: FilterValuesMap;
  onControlledChange?: (next: FilterValuesMap) => void;
  syncUrlParams?: boolean;
}) {
  const { configs, controlledValues, onControlledChange, syncUrlParams = false } = options;

  const [internalValues, setInternalValues] = React.useState<FilterValuesMap>(() => {
    if (syncUrlParams && typeof window !== 'undefined') {
      return readValuesFromSearchParams(configs, new URLSearchParams(window.location.search));
    }
    return buildEmptyFilterValues(configs);
  });

  const appliedValues = controlledValues ?? internalValues;

  const setAppliedValues = React.useCallback(
    (next: FilterValuesMap) => {
      if (onControlledChange) {
        onControlledChange(next);
      } else {
        setInternalValues(next);
      }
      if (syncUrlParams && typeof window !== 'undefined') {
        const current = new URLSearchParams(window.location.search);
        const updated = writeValuesToSearchParams(configs, next, current);
        const queryString = updated.toString();
        const nextUrl = `${window.location.pathname}${queryString ? `?${queryString}` : ''}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
      }
    },
    [onControlledChange, syncUrlParams, configs],
  );

  const activeChips = React.useMemo(
    () => buildActiveFilterChips(configs, appliedValues),
    [configs, appliedValues],
  );

  const removeChip = React.useCallback(
    (chip: ActiveFilterChipItem) => {
      const next = removeFilterChipValue(configs, appliedValues, chip);
      setAppliedValues(next);
    },
    [configs, appliedValues, setAppliedValues],
  );

  const clearAll = React.useCallback(() => {
    setAppliedValues(buildEmptyFilterValues(configs));
  }, [configs, setAppliedValues]);

  return {
    appliedValues,
    setAppliedValues,
    activeChips,
    activeCount: activeChips.length,
    removeChip,
    clearAll,
  };
}
