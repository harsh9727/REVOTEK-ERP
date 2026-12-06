export interface ExportColumn<T> {
  key: string;
  header: string;
  getValue: (row: T) => string | number | boolean | null | undefined;
}

function escapeCsvValue(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);
  // Neutralize spreadsheet formula injection payloads in CSV cells
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Trigger a client browser download from an in-memory Blob. */
export function saveBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv<T>(
  filename: string,
  columns: ExportColumn<T>[],
  rows: T[],
): void {
  const headerLine = columns.map((col) => escapeCsvValue(col.header)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((col) => escapeCsvValue(col.getValue(row))).join(','),
  );
  const csv = [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  saveBlobDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export async function exportRowsToExcel<T>(
  filename: string,
  sheetName: string,
  columns: ExportColumn<T>[],
  rows: T[],
): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Revotek Elevators ERP';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet(sheetName.slice(0, 31) || 'Export');
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: Math.max(16, col.header.length + 6),
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF123B70' },
  };

  for (const row of rows) {
    const record: Record<string, string | number | boolean> = {};
    for (const col of columns) {
      const val = col.getValue(row);
      record[col.key] = val === null || val === undefined ? '' : val;
    }
    sheet.addRow(record);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  saveBlobDownload(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
