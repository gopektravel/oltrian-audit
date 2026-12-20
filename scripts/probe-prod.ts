import { openDbForScript } from "./lib/open-db";
async function main() {
  const db = await openDbForScript();
  const r = await db.one("select current_user as u, current_setting('search_path') as sp");
  console.log(r);
  const t = await db.one("select count(*)::int as n from audit_migrations");
  console.log(t);
  await db.close();
}
void main().catch((e) => { console.error("ERR", e.message); process.exit(1); });
