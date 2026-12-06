import type { ReportColumnMeta } from '@revotek/shared';

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function renderEnterpriseReportCsv(params: {
  columns: ReportColumnMeta[];
  rows: Array<Record<string, unknown>>;
}): Buffer {
  const { columns, rows } = params;
  const headerLine = columns.map((c) => escapeCsvCell(c.header)).join(',');
  const lines = rows.map((row) =>
    columns
      .map((c) => {
        const val = row[c.key];
        if (c.format === 'boolean') {
          return escapeCsvCell(val === true || val === 'true' ? 'Yes' : 'No');
        }
        return escapeCsvCell(val);
      })
      .join(','),
  );
  const content = `\uFEFF${[headerLine, ...lines].join('\r\n')}\r\n`;
  return Buffer.from(content, 'utf8');
}
