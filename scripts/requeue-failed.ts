/** Run ONLY while the dev server is stopped (PGlite is single-process). */
import { openDbForScript } from "./lib/open-db";
async function main() {
  const db = await openDbForScript();
  const rows = await db.many<{ id: string; audit_id: string; status: string; attempts: number; max_attempts: number }>(
    "select id, audit_id, status, attempts, max_attempts from audit_jobs where status = 'failed'",
  );
  for (const r of rows) {
    await db.query("update audit_jobs set status = 'queued', attempts = 0, locked_by = null, locked_at = null, error = null, updated_at = now() where id = $1", [r.id]);
    await db.query("update audits set status = 'queued' where id = $1", [r.audit_id]);
    console.log("requeued", r.id.slice(0, 8), "for", r.audit_id.slice(0, 8), `(was ${r.attempts}/${r.max_attempts})`);
  }
  if (!rows.length) console.log("no failed jobs");
  await db.close();
}
void main().catch((e) => { console.error(e); process.exit(1); });
