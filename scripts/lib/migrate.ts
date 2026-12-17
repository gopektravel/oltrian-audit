import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "../../src/lib/db/driver";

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
    await db.exec(sql);
    await db.query("insert into audit_migrations (version) values ($1) on conflict do nothing", [file]);
    done.push(file);
  }
  return done;
}
