import { describe, expect, it } from 'vitest';
import { SYSTEM_REPORT_CATALOG } from '../modules/reports/report-catalog.js';

describe('Report Management Phase 7 — CEO Executive Reports Catalog & Integrity', () => {
  it('registers all 15 executive CEO business intelligence reports with valid schemas', () => {
    const ceoReports = SYSTEM_REPORT_CATALOG.filter((r) => r.category === 'ceo');
    expect(ceoReports).toHaveLength(15);

    const expectedKeys = [
      'ceo.overall_performance',
      'ceo.monthly_revenue',
      'ceo.income_vs_expense',
      'ceo.profitability',
      'ceo.outstanding_payments',
      'ceo.customer_growth',
      'ceo.amc_new_vs_renewals',
      'ceo.amc_active_vs_expired',
      'ceo.department_performance',
      'ceo.employee_productivity',
      'ceo.purchase_vs_sales',
      'ceo.inventory_valuation',
      'ceo.complaint_service_performance',
      'ceo.monthly_comparison',
      'ceo.fy_comparison',
    ];

    for (const key of expectedKeys) {
      const found = ceoReports.find((r) => r.dataSourceKey === key);
      expect(found).toBeDefined();
      expect(found?.availableColumns.length).toBeGreaterThanOrEqual(3);
    }
  });
});
