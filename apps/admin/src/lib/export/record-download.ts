import type { RecordExportDocument, RecordExportEntityType } from '@revotek/shared';
import type { RecordDownloadFormat } from '@/components/shared/DownloadFormatDialog';
import { apiGet, apiGetBlob } from '@/lib/api/client';

function saveBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function sanitizeWorksheetName(raw: string, usedNames: Set<string>): string {
  const base = raw.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Sheet';
  let candidate = base;
  let idx = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${base.slice(0, 24)}_${idx}`;
    idx += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function toExcelCellValue(value: string | number | undefined): string | number {
  if (value === undefined) return '—';
  if (typeof value === 'number') return value;
  const trimmed = value.trim();
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    if (Number.isFinite(num)) return num;
  }
  return value;
}

export async function generateWorkbookFromRecordExport(doc: RecordExportDocument): Promise<Blob> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = doc.company.name || 'Revotek Elevators ERP';
  workbook.created = new Date(doc.generatedAt);

  const usedSheets = new Set<string>();
  const overview = workbook.addWorksheet(sanitizeWorksheetName('Overview', usedSheets));
  overview.columns = [
    { key: 'label', width: 28 },
    { key: 'value', width: 54 },
  ];

  const titleRow = overview.addRow([doc.title, '']);
  titleRow.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  titleRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123B70' } };
  overview.mergeCells(`A${titleRow.number}:B${titleRow.number}`);

  const metaRow = overview.addRow([
    doc.subtitle ?? doc.company.name,
    `Generated: ${new Date(doc.generatedAt).toLocaleString()}`,
  ]);
  metaRow.font = { italic: true, size: 10, color: { argb: 'FF475569' } };
  overview.addRow([]);

  for (const section of doc.sections) {
    if (section.fields.length === 0) continue;
    const secRow = overview.addRow([section.title, '']);
    secRow.font = { bold: true, size: 11, color: { argb: 'FF123B70' } };
    secRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    overview.mergeCells(`A${secRow.number}:B${secRow.number}`);

    for (const field of section.fields) {
      const r = overview.addRow([field.label, field.value]);
      r.getCell(1).font = { bold: true, color: { argb: 'FF334155' } };
      r.getCell(2).alignment = { wrapText: true };
    }
    overview.addRow([]);
  }

  if (doc.securityNotice) {
    const noteRow = overview.addRow(['Security Notice', doc.securityNotice]);
    noteRow.font = { italic: true, size: 9, color: { argb: 'FF64748B' } };
  }

  for (const table of doc.tables) {
    const ws = workbook.addWorksheet(
      sanitizeWorksheetName(table.sheetName || table.title, usedSheets),
    );
    ws.columns = table.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: Math.max(16, Math.min(40, c.header.length + 8)),
    }));

    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123B70' } };

    for (const row of table.rows) {
      const normalized: Record<string, string | number> = {};
      for (const col of table.columns) {
        normalized[col.key] = toExcelCellValue(row[col.key]);
      }
      ws.addRow(normalized);
    }

    if (table.rows.length === 0) {
      ws.addRow({ [table.columns[0]?.key ?? 'col']: 'No records available' });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function downloadRecordReport(
  entityType: RecordExportEntityType,
  id: string,
  format: RecordDownloadFormat,
  fallbackFilenameBase?: string,
): Promise<string> {
  if (format === 'pdf') {
    const { blob, filename } = await apiGetBlob(`/exports/records/${entityType}/${id}/pdf`);
    const outName = filename || `${fallbackFilenameBase ?? `${entityType}_${id.slice(0, 8)}`}.pdf`;
    saveBlobDownload(blob, outName);
    return outName;
  }

  const res = await apiGet<RecordExportDocument>(`/exports/records/${entityType}/${id}/data`);
  const doc = res.data;
  const blob = await generateWorkbookFromRecordExport(doc);
  const outName = `${doc.filenameBase || fallbackFilenameBase || `${entityType}_${id.slice(0, 8)}`}.xlsx`;
  saveBlobDownload(blob, outName);
  return outName;
}
