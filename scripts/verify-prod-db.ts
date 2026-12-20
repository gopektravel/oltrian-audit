/** Verify the app role against a real Postgres (production Supabase).
 * Migrations run through the owner path (service role / supabase), never the app role. */
import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";

async function main() {
  const db = await openDbForScript();
  console.log("dialect:", db.dialect);
  const repo = new AuditRepository(db);
  const audit = await repo.createAudit({ businessName: "Prod Verification", websiteUrl: "https://oltrian.com", location: "Ghent", source: "verification" });
  console.log("created audit:", audit.id);
  await repo.enqueueJob(audit.id);
  const job = await repo.claimJob("prod-verifier");
  console.log("claimed job:", job?.id, "attempts:", job?.attempts);
  if (job) await repo.finishJob(job.id, "succeeded");
  await repo.saveBi(audit.id, { identity: { name: { value: "Prod Verification", confidence: "stated" }, locations: [] } } as never, "verify", 0.1);
  const bi = await repo.getBi(audit.id);
  console.log("bi version:", bi?.version);
  await repo.deleteAudit(audit.id);
  console.log("cleaned up:", (await repo.getAudit(audit.id)) === null);
  await db.close();
}
void main().catch((e) => {
  console.error("FAILED:", e.message);
  process.exit(1);
});
