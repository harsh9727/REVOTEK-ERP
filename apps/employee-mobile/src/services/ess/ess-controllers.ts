import { useEffect, useRef, useState } from 'react';
import {
  EMPLOYEE_REQUEST_CATEGORIES,
  type EmployeeRequestCategory,
} from '@revotek/shared';
import { parseAxiosError, type ApiClientError } from '@/services/api/api-errors';
import { createClientIdempotencyKey } from '@/services/ess/ess.utils';

export function isValidEmployeeRequestCategoryParam(
  raw: unknown,
): raw is EmployeeRequestCategory {
  return (
    typeof raw === 'string' &&
    (EMPLOYEE_REQUEST_CATEGORIES as readonly string[]).includes(raw)
  );
}

export interface EmployeeRequestRouteSyncTarget {
  setCategoryFilter: (value: EmployeeRequestCategory | 'all') => void;
  setNewCategory: (value: EmployeeRequestCategory) => void;
  setCreateVisible: (value: boolean) => void;
}

export function getInitialEmployeeRequestRouteState(rawCategory: unknown): {
  categoryFilter: EmployeeRequestCategory | 'all';
  createVisible: boolean;
  newCategory: EmployeeRequestCategory;
} {
  const initialValid = isValidEmployeeRequestCategoryParam(rawCategory);
  return {
    categoryFilter: initialValid ? rawCategory : 'all',
    createVisible: initialValid,
    newCategory: initialValid ? rawCategory : 'general_hr',
  };
}

/**
 * Syncs kept-mounted Employee Requests route state when deep-link query params change (BUG-3C-03).
 */
export function syncEmployeeRequestRouteCategory(
  rawCategory: unknown,
  target: EmployeeRequestRouteSyncTarget,
): boolean {
  if (!isValidEmployeeRequestCategoryParam(rawCategory)) {
    return false;
  }
  target.setCategoryFilter(rawCategory);
  target.setNewCategory(rawCategory);
  target.setCreateVisible(true);
  return true;
}

export function useEmployeeRequestRouteCategorySync(rawCategory: unknown) {
  const initial = getInitialEmployeeRequestRouteState(rawCategory);
  const [categoryFilter, setCategoryFilter] = useState<EmployeeRequestCategory | 'all'>(
    initial.categoryFilter,
  );
  const [createVisible, setCreateVisible] = useState(initial.createVisible);
  const [newCategory, setNewCategory] = useState<EmployeeRequestCategory>(initial.newCategory);

  useEffect(() => {
    syncEmployeeRequestRouteCategory(rawCategory, {
      setCategoryFilter,
      setNewCategory,
      setCreateVisible,
    });
  }, [rawCategory]);

  return {
    categoryFilter,
    setCategoryFilter,
    createVisible,
    setCreateVisible,
    newCategory,
    setNewCategory,
  };
}

export function shouldPreservePunchIdempotencyKey(error: Pick<ApiClientError, 'kind'>): boolean {
  return error.kind === 'network_error' || error.kind === 'timeout';
}

export interface AttendancePunchRetryGuard {
  acquireKey: () => string;
  peekKey: () => string | null;
  markSucceeded: () => void;
  handleError: (error: unknown) => { normalized: ApiClientError; keyPreserved: boolean };
}

/**
 * Retains pending Idempotency-Key across transient network/timeout errors so retries stay idempotent (BUG-3C-04).
 */
export function createAttendancePunchRetryGuard(): AttendancePunchRetryGuard {
  let pendingKey: string | null = null;
  return {
    acquireKey() {
      if (!pendingKey) {
        pendingKey = createClientIdempotencyKey();
      }
      return pendingKey;
    },
    peekKey() {
      return pendingKey;
    },
    markSucceeded() {
      pendingKey = null;
    },
    handleError(error: unknown) {
      const normalized = parseAxiosError(error);
      const keyPreserved = shouldPreservePunchIdempotencyKey(normalized);
      if (!keyPreserved) {
        pendingKey = null;
      }
      return { normalized, keyPreserved };
    },
  };
}

export function useAttendancePunchRetryGuard(): AttendancePunchRetryGuard {
  const ref = useRef<AttendancePunchRetryGuard | null>(null);
  if (!ref.current) {
    ref.current = createAttendancePunchRetryGuard();
  }
  return ref.current;
}
