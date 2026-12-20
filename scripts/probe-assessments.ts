import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";
async function main() {
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const rows = await db.many<{ specialist: string; status: string; score: number | null; summary: string }>("select specialist, status, score, left(summary, 140) as summary from audit_assessments order by specialist");
  console.log(JSON.stringify(rows, null, 1));
  await db.close();
}
void main();
