import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";
async function main() {
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const audits = await db.many<{ id: string; business_name: string; status: string }>("select id, business_name, status from audits order by created_at desc limit 3");
  for (const a of audits) {
    const stages = await repo.stageStatus(a.id);
    const bi = await repo.getBi(a.id);
    const qs = await repo.listQuestions(a.id);
    console.log(JSON.stringify({ id: a.id.slice(0,8), name: a.business_name, status: a.status, stages, coverage: bi?.coverage, questions: qs.length, pages: bi?.document.website?.pagesCrawled, title: bi?.document.website?.title }));
  }
  await db.close();
}
void main();
