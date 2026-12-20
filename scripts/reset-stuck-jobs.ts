/** Run ONLY while the dev server is stopped (PGlite is single-process). */
import { openDbForScript } from "./lib/open-db";
async function main() {
  const db = await openDbForScript();
  const rows = await db.many<{ id: string; audit_id: string; status: string }>("select id, audit_id, status from audit_jobs where status = 'running'");
  for (const r of rows) {
    await db.query("update audit_jobs set status = 'queued', locked_by = null, locked_at = null, updated_at = now() where id = $1", [r.id]);
    console.log("requeued", r.id.slice(0, 8), "for", r.audit_id.slice(0, 8));
  }
  if (!rows.length) console.log("no running jobs");
  await db.close();
}
void main().catch((e) => { console.error(e); process.exit(1); });
