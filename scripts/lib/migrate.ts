import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../src/lib/db/driver";

/**
 * Split SQL on top-level semicolons, respecting dollar-quoted blocks and strings.
 * Multi-statement migration files must run statement by statement so that
 * `create ... if not exists` re-runs stay harmless.
 */
export function splitSql(sql: string): string[] {
  const parts: string[] = [];
  let current = "";
  let dollarTag: string | null = null;
  let inSingle = false;
  let inLineComment = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (inLineComment) {
      current += ch;
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (dollarTag) {
      current += ch;
      if (sql.startsWith(dollarTag, i) ) {
        // closing tag (we already appended its first char via current += ch above only for '$')
        const tag = dollarTag;
        current += sql.slice(i + 1, i + tag.length);
        i += tag.length - 1;
        dollarTag = null;
      }
      continue;
    }
    if (inSingle) {
      current += ch;
      if (ch === "'") inSingle = false;
      continue;
    }
    if (sql.startsWith("--", i)) {
      inLineComment = true;
      current += "--";
      i++;
      continue;
    }
    const dollar = sql.slice(i).match(/^\$[A-Za-z_0-9]*\$/);
    if (dollar) {
      dollarTag = dollar[0];
      current += dollarTag;
      i += dollarTag.length - 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      current += ch;
      continue;
    }
    if (ch === ";") {
      parts.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  parts.push(current);
  const meaningful = (p: string) => p.replace(/--[^\n]*/g, "").trim().length > 0;
  return parts.map((p) => p.trim()).filter(meaningful);
}

/** Apply every migrations/*.sql file that has not been recorded yet, in order. */
export async function migrate(db: Db, migrationsDir = path.join(process.cwd(), "migrations")): Promise<string[]> {
  await db.exec(`create table if not exists audit_migrations (
    version text primary key,
    applied_at timestamptz not null default now()
  )`);
  const applied = new Set((await db.many<{ version: string }>("select version from audit_migrations")).map((r: { version: string }) => r.version));
  const files = (await readdir(migrationsDir)).filter((f) => f.endsWith(".sql")).sort();
  const done: string[] = [];
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(migrationsDir, file), "utf8");
    for (const stmt of splitSql(sql)) {
      await db.exec(stmt);
    }
    await db.query("insert into audit_migrations (version) values ($1) on conflict do nothing", [file]);
    done.push(file);
  }
  return done;
}
