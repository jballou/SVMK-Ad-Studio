// Read-only export of every table in the Ad Studio Postgres to JSON files.
// Usage: DATABASE_URL=... node scripts/export-db.mjs <output-dir>
// Writes one <table>.json per table plus _summary.json. Never writes to the database.
import postgres from "postgres";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir || !process.env.DATABASE_URL) {
  console.error("Usage: DATABASE_URL=... node scripts/export-db.mjs <output-dir>");
  process.exit(1);
}
mkdirSync(dir, { recursive: true });

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 20, idle_timeout: 5 });
const MAX = Number(process.env.MAX_ROWS || 200000);

try {
  const tables = await sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`;
  const summary = {};
  for (const { table_name: t } of tables) {
    const [{ n }] = await sql.unsafe(`select count(*)::int n from "${t}"`);
    if (n > MAX) {
      summary[t] = { rows: n, skipped: true };
      console.log(t, n, "(skipped: over MAX_ROWS)");
      continue;
    }
    const rows = await sql.unsafe(`select * from "${t}"`);
    writeFileSync(join(dir, `${t}.json`), JSON.stringify(rows));
    summary[t] = { rows: n };
    console.log(t, n);
  }
  writeFileSync(join(dir, "_summary.json"), JSON.stringify(summary, null, 1));
} catch (e) {
  console.error("EXPORT FAILED:", e.code, String(e.message).slice(0, 200));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
