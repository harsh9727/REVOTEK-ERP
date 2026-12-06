import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

interface JournalEntry {
  idx: number;
  when: number;
  tag: string;
}

/**
 * PostgreSQL forbids using newly added enum labels (ALTER TYPE ... ADD VALUE) inside the same
 * transaction that introduced them (SQLSTATE 55P04). Since Drizzle runs pending migrations inside
 * a single transaction, pre-commit any pending ADD VALUE statements for existing enum types first.
 */
async function main(): Promise<void> {
  const databaseUrl =
    process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/revotek_erp';
  const migrationsDir = path.resolve(process.cwd(), 'src/db/migrations');
  const journalRaw = await fs.readFile(path.join(migrationsDir, 'meta/_journal.json'), 'utf8');
  const journal = JSON.parse(journalRaw) as { entries: JournalEntry[] };

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    let lastCreatedAt = -1;
    try {
      const res = await client.query<{ created_at: string }>(
        'SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1',
      );
      if (res.rows[0]?.created_at) {
        lastCreatedAt = Number(res.rows[0].created_at);
      }
    } catch {
      // Fresh database without drizzle.__drizzle_migrations table yet
    }

    const pending = journal.entries.filter((entry) => entry.when > lastCreatedAt);
    if (pending.length === 0) return;

    const existingTypesRes = await client.query<{ nspname: string; typname: string }>(
      `SELECT n.nspname, t.typname
       FROM pg_type t
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE t.typtype = 'e'`,
    );
    const existingEnums = new Set(
      existingTypesRes.rows.map((r) => `"${r.nspname}"."${r.typname}"`),
    );

    const alterRegex =
      /ALTER\s+TYPE\s+("[^"]+"\."[^"]+"|"[^"]+")\s+ADD\s+VALUE(?:\s+IF\s+NOT\s+EXISTS)?\s+('[^']+'(?:\s+(?:BEFORE|AFTER)\s+'[^']+')?)\s*;/gi;

    for (const entry of pending) {
      const sqlPath = path.join(migrationsDir, `${entry.tag}.sql`);
      const sql = await fs.readFile(sqlPath, 'utf8');
      for (const match of sql.matchAll(alterRegex)) {
        const typeName = match[1];
        const valueClause = match[2];
        if (!typeName || !valueClause) continue;
        const qualifiedType = typeName.includes('.') ? typeName : `"public".${typeName}`;
        if (!existingEnums.has(qualifiedType)) continue;
        await client.query(`ALTER TYPE ${qualifiedType} ADD VALUE IF NOT EXISTS ${valueClause};`);
      }
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  process.stderr.write(
    `Pre-migration enum step failed: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`,
  );
  process.exit(1);
});
