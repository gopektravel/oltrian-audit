import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";
async function main() {
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const jobs = await db.many("select id, audit_id, status, attempts, run_after, locked_by from audit_jobs order by created_at desc limit 5");
  console.log(JSON.stringify(jobs, null, 1));
  await db.close();
}
void main();
