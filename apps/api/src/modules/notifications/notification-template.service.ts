export function escapeTemplateHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const VARIABLE_TOKEN_REGEX = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function extractTemplateVariables(templateText: string): string[] {
  const vars = new Set<string>();
  for (const match of templateText.matchAll(VARIABLE_TOKEN_REGEX)) {
    if (match[1]) vars.add(match[1]);
  }
  return Array.from(vars);
}

/**
 * Safely interpolates `{{variable}}` placeholders with optional HTML-escaping.
 * Zero arbitrary code execution or unsafe HTML evaluation.
 */
export function renderSafeTemplateText(
  templateText: string,
  variables: Record<string, string | number | boolean | null | undefined>,
  options: { htmlEscapeValues?: boolean } = {},
): string {
  return templateText.replace(VARIABLE_TOKEN_REGEX, (_full, key: string) => {
    const raw = variables[key];
    if (raw === undefined || raw === null) return '';
    const str = String(raw);
    return options.htmlEscapeValues ? escapeTemplateHtml(str) : str;
  });
}

export function renderSafeEmailHtmlFromText(subject: string, plainBody: string): string {
  const safeSubject = escapeTemplateHtml(subject);
  const safeLines = escapeTemplateHtml(plainBody)
    .split(/\r?\n/)
    .map((line) => (line.trim() === '' ? '<br/>' : `<p style="margin:0 0 8px 0;">${line}</p>`))
    .join('');

  return [
    '<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111827;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">',
    `<div style="background:#123B70;color:#ffffff;padding:14px 20px;font-weight:bold;font-size:15px;">${safeSubject}</div>`,
    `<div style="padding:18px 20px;font-size:14px;line-height:1.5;">${safeLines}</div>`,
    '<div style="background:#f8fafc;color:#64748b;padding:10px 20px;font-size:11px;border-top:1px solid #e2e8f0;">Revotek Elevators ERP — Automated Notification</div>',
    '</div>',
  ].join('');
}
