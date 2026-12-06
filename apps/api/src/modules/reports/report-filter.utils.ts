import type {
  GlobalReportFilters,
  ReportColumnMeta,
  ReportExecuteInput,
  ReportFilterCondition,
  ReportFilterGroup,
} from '@revotek/shared';

export interface ReportRowMeta {
  recordDate?: string | null;
  departmentId?: string | null;
  employeeId?: string | null;
  customerId?: string | null;
  supplierId?: string | null;
  siteId?: string | null;
  building?: string | null;
  elevatorId?: string | null;
  createdByUserId?: string | null;
  status?: string | null;
  priority?: string | null;
  amountValue?: number | null;
}

export type AdapterRow = Record<string, unknown> & {
  id: string;
  _meta?: ReportRowMeta;
};

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function resolveDateBounds(filters?: GlobalReportFilters): {
  fromDate?: string;
  toDate?: string;
} {
  if (!filters) return {};
  const preset = filters.datePreset ?? 'all';
  const now = new Date();

  if (preset === 'all') {
    if (filters.financialYear && /^\d{4}-\d{4}$/.test(filters.financialYear)) {
      const startYr = Number(filters.financialYear.slice(0, 4));
      return { fromDate: `${startYr}-04-01`, toDate: `${startYr + 1}-03-31` };
    }
    return {
      ...(filters.fromDate ? { fromDate: filters.fromDate } : {}),
      ...(filters.toDate ? { toDate: filters.toDate } : {}),
    };
  }

  if (preset === 'today') {
    const t = toIsoDate(now);
    return { fromDate: t, toDate: t };
  }

  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setUTCDate(y.getUTCDate() - 1);
    const t = toIsoDate(y);
    return { fromDate: t, toDate: t };
  }

  if (preset === 'this_week') {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const day = d.getUTCDay();
    const diff = day === 0 ? 6 : day - 1;
    const start = new Date(d);
    start.setUTCDate(d.getUTCDate() - diff);
    return { fromDate: toIsoDate(start), toDate: toIsoDate(now) };
  }

  if (preset === 'this_month') {
    const yr = now.getUTCFullYear();
    const mo = String(now.getUTCMonth() + 1).padStart(2, '0');
    return { fromDate: `${yr}-${mo}-01`, toDate: toIsoDate(now) };
  }

  if (preset === 'previous_month') {
    const prevEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
    const yr = prevEnd.getUTCFullYear();
    const mo = String(prevEnd.getUTCMonth() + 1).padStart(2, '0');
    return { fromDate: `${yr}-${mo}-01`, toDate: toIsoDate(prevEnd) };
  }

  if (preset === 'financial_year') {
    if (filters.financialYear && /^\d{4}-\d{4}$/.test(filters.financialYear)) {
      const startYr = Number(filters.financialYear.slice(0, 4));
      return { fromDate: `${startYr}-04-01`, toDate: `${startYr + 1}-03-31` };
    }
    const yr = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
    return { fromDate: `${yr}-04-01`, toDate: `${yr + 1}-03-31` };
  }

  return {
    ...(filters.fromDate ? { fromDate: filters.fromDate } : {}),
    ...(filters.toDate ? { toDate: filters.toDate } : {}),
  };
}

function evaluateCondition(row: AdapterRow, cond: ReportFilterCondition): boolean {
  const raw = row[cond.field];
  const str = raw === null || raw === undefined ? '' : String(raw);
  const valStr = cond.value === null || cond.value === undefined ? '' : String(cond.value);

  switch (cond.operator) {
    case 'eq':
      return str.toLowerCase() === valStr.toLowerCase();
    case 'neq':
      return str.toLowerCase() !== valStr.toLowerCase();
    case 'contains':
      return str.toLowerCase().includes(valStr.toLowerCase());
    case 'not_contains':
      return !str.toLowerCase().includes(valStr.toLowerCase());
    case 'is_empty':
      return str.trim() === '';
    case 'is_not_empty':
      return str.trim() !== '';
    case 'gt': {
      const n = Number(raw);
      const t = Number(cond.value);
      return Number.isFinite(n) && Number.isFinite(t) ? n > t : str > valStr;
    }
    case 'lt': {
      const n = Number(raw);
      const t = Number(cond.value);
      return Number.isFinite(n) && Number.isFinite(t) ? n < t : str < valStr;
    }
    case 'between': {
      const n = Number(raw);
      const lo = Number(cond.value);
      const hi = Number(cond.valueTo);
      if (Number.isFinite(n) && Number.isFinite(lo) && Number.isFinite(hi)) {
        return n >= lo && n <= hi;
      }
      const loS = valStr;
      const hiS = cond.valueTo === null || cond.valueTo === undefined ? '' : String(cond.valueTo);
      return str >= loS && (!hiS || str <= hiS);
    }
    default:
      return true;
  }
}

function matchesFilterGroup(row: AdapterRow, group?: ReportFilterGroup): boolean {
  if (!group || group.conditions.length === 0) return true;
  if (group.conjunction === 'OR') {
    return group.conditions.some((c) => evaluateCondition(row, c));
  }
  return group.conditions.every((c) => evaluateCondition(row, c));
}

export function applyReportTransforms(
  rawRows: AdapterRow[],
  input: ReportExecuteInput,
  columns: ReportColumnMeta[],
  options?: { skipPagination?: boolean },
): {
  rows: Array<Record<string, unknown>>;
  totals: Record<string, number>;
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
} {
  const gf = input.globalFilters;
  const { fromDate, toDate } = resolveDateBounds(gf);
  const search = input.search?.trim().toLowerCase() ?? '';
  const selectedSet =
    input.selectedIds && input.selectedIds.length > 0 ? new Set(input.selectedIds) : null;

  const filtered = rawRows.filter((row) => {
    if (selectedSet && !selectedSet.has(row.id)) return false;

    const meta = row._meta ?? {};
    if (fromDate || toDate) {
      const recDate = (meta.recordDate ?? '').slice(0, 10);
      if (recDate) {
        if (fromDate && recDate < fromDate) return false;
        if (toDate && recDate > toDate) return false;
      }
    }

    if (gf?.departmentId && meta.departmentId && meta.departmentId !== gf.departmentId) {
      return false;
    }
    if (gf?.departmentId && meta.departmentId === undefined && row.departmentId && row.departmentId !== gf.departmentId) {
      return false;
    }
    if (gf?.employeeId && meta.employeeId !== gf.employeeId) return false;
    if (gf?.customerId && meta.customerId !== gf.customerId) return false;
    if (gf?.supplierId && meta.supplierId !== gf.supplierId) return false;
    if (gf?.siteId && meta.siteId !== gf.siteId) return false;
    if (gf?.elevatorId && meta.elevatorId !== gf.elevatorId) return false;
    if (gf?.createdByUserId && meta.createdByUserId !== gf.createdByUserId) return false;
    if (gf?.building) {
      const b = (meta.building ?? String(row.buildingWing ?? row.siteName ?? '')).toLowerCase();
      if (!b.includes(gf.building.toLowerCase())) return false;
    }
    if (gf?.status && gf.status !== 'all') {
      const st = (meta.status ?? String(row.status ?? row.employmentStatus ?? '')).toLowerCase();
      if (st !== gf.status.toLowerCase()) return false;
    }
    if (gf?.priority && gf.priority !== 'all') {
      const pr = (meta.priority ?? String(row.priority ?? row.severity ?? '')).toLowerCase();
      if (pr !== gf.priority.toLowerCase()) return false;
    }
    if (gf?.minAmount !== undefined && Number.isFinite(gf.minAmount)) {
      const amt = meta.amountValue ?? Number(row.totalAmount ?? row.amount ?? row.grandTotal ?? row.netPayable ?? 0);
      if (amt < gf.minAmount) return false;
    }
    if (gf?.maxAmount !== undefined && Number.isFinite(gf.maxAmount)) {
      const amt = meta.amountValue ?? Number(row.totalAmount ?? row.amount ?? row.grandTotal ?? row.netPayable ?? 0);
      if (amt > gf.maxAmount) return false;
    }

    if (search) {
      const hit = columns.some((c) => {
        const val = row[c.key];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(search);
      });
      if (!hit && !row.id.toLowerCase().includes(search)) return false;
    }

    if (!matchesFilterGroup(row, input.filterGroup)) return false;

    return true;
  });

  if (input.sortBy) {
    const sortKey = input.sortBy;
    const mult = input.sortOrder === 'asc' ? 1 : -1;
    filtered.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const an = typeof av === 'number' ? av : Number(av);
      const bn = typeof bv === 'number' ? bv : Number(bv);
      if (typeof av === 'number' && typeof bv === 'number') {
        return (av - bv) * mult;
      }
      if (!Number.isNaN(an) && !Number.isNaN(bn) && av !== '' && bv !== '') {
        return (an - bn) * mult;
      }
      return String(av ?? '').localeCompare(String(bv ?? '')) * mult;
    });
  }

  const totals: Record<string, number> = {};
  for (const col of columns) {
    if (col.format === 'currency' || col.format === 'number') {
      let sum = 0;
      let anyNum = false;
      for (const r of filtered) {
        const n = Number(r[col.key]);
        if (Number.isFinite(n)) {
          sum += n;
          anyNum = true;
        }
      }
      if (anyNum) {
        totals[col.key] = Math.round(sum * 100) / 100;
      }
    }
  }

  const totalItems = filtered.length;
  const pageSize = options?.skipPagination ? Math.max(1, totalItems) : input.pageSize;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(input.page, totalPages);
  const start = options?.skipPagination ? 0 : (page - 1) * pageSize;
  const sliced = options?.skipPagination ? filtered : filtered.slice(start, start + pageSize);

  const rows = sliced.map((r) => {
    const copy = { ...r };
    delete copy._meta;
    return copy;
  });

  return {
    rows,
    totals,
    pagination: {
      page,
      pageSize,
      totalItems,
      totalPages,
    },
  };
}
