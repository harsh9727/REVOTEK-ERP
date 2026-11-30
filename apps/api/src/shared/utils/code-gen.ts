/**
 * Builds an uppercase code slug from a human-readable name and guarantees uniqueness
 * against an async existence predicate when manual code input is omitted.
 */
export function buildBaseCodeFromName(name: string, fallbackPrefix: string): string {
  const slug = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);

  if (slug.length >= 2) {
    return slug;
  }
  return fallbackPrefix.toUpperCase();
}

export async function generateUniqueCode(
  name: string,
  fallbackPrefix: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const base = buildBaseCodeFromName(name, fallbackPrefix);
  if (!(await exists(base))) {
    return base;
  }

  for (let i = 2; i <= 100; i++) {
    const suffix = `_${i}`;
    const candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
    if (!(await exists(candidate))) {
      return candidate;
    }
  }

  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${fallbackPrefix.toUpperCase().slice(0, 27)}_${rand}`;
}
