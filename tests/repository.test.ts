import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb } from "../src/lib/db";
import type { Db } from "../src/lib/db/driver";
import { AuditRepository } from "../src/lib/db/repository";
import { SqlDb } from "../src/lib/db/driver";
import { migrate } from "../scripts/lib/migrate";

let db: Db;
let repo: AuditRepository;

beforeAll(async () => {
  db = await openDb({ AUDIT_DB: "memory" } as unknown as NodeJS.ProcessEnv);
  await migrate(db);
  repo = new AuditRepository(db);
});

afterAll(async () => {
  await db.close();
});

describe("audit repository", () => {
  it("creates and reads audits", async () => {
    const a = await repo.createAudit({ businessName: "Test Plumbing", websiteUrl: "https://example.com" });
    expect(a.business_name).toBe("Test Plumbing");
    expect(a.status).toBe("draft");
    const fetched = await repo.getAudit(a.id);
    expect(fetched?.id).toBe(a.id);
  });

  it("updates with version increments", async () => {
    const a = await repo.createAudit({ businessName: "Versioned Co" });
    const b = await repo.updateAudit(a.id, { business_name: "Renamed Co", status: "queued" });
    expect(b.business_name).toBe("Renamed Co");
    expect(b.version).toBe(2);
  });

  it("stores BI with immutable versions", async () => {
    const a = await repo.createAudit({ businessName: "BI Co" });
    const doc = { identity: { name: { value: "BI Co", confidence: "verified" as const }, locations: [] } };
    expect(await repo.saveBi(a.id, doc as never)).toBe(1);
    expect(await repo.saveBi(a.id, { ...doc, notes: ["v2"] } as never)).toBe(2);
    const current = await repo.getBi(a.id);
    expect(current?.version).toBe(2);
    const versions = await db.many<{ version: number }>("select version from audit_bi_versions where audit_id = $1 order by version", [a.id]);
    expect(versions.map((v) => v.version)).toEqual([1, 2]);
  });

  it("dedupes evidence by content hash", async () => {
    const a = await repo.createAudit({ businessName: "Evidence Co" });
    const ev = [{ collector: "crawler", kind: "fact", claim: "HTTPS enabled", confidence: "verified" as const, contentHash: "h1", observedAt: new Date().toISOString() }];
    expect(await repo.addEvidence(a.id, ev)).toBe(1);
    expect(await repo.addEvidence(a.id, ev)).toBe(0);
    expect((await repo.listEvidence(a.id)).length).toBe(1);
  });

  it("prevents duplicate active jobs", async () => {
    const a = await repo.createAudit({ businessName: "Job Co" });
    const j1 = await repo.enqueueJob(a.id);
    const j2 = await repo.enqueueJob(a.id);
    expect(j2.id).toBe(j1.id);
    const audit = await repo.getAudit(a.id);
    expect(audit?.status).toBe("queued");
    // clean up so the shared queue stays empty for later tests
    await repo.finishJob(j1.id, "succeeded");
  });

  it("claims a job once", async () => {
    const a = await repo.createAudit({ businessName: "Claim Co" });
    const j = await repo.enqueueJob(a.id);
    const c1 = await repo.claimJob("worker-1");
    expect(c1?.id).toBe(j.id);
    expect(c1?.attempts).toBe(1);
    const c2 = await repo.claimJob("worker-2");
    expect(c2).toBeNull();
    await repo.finishJob(j.id, "succeeded");
    const after = await repo.getJob(j.id);
    expect(after?.status).toBe("succeeded");
  });

  it("tracks stage runs and resume state", async () => {
    const a = await repo.createAudit({ businessName: "Stage Co" });
    const j = await repo.enqueueJob(a.id);
    const attempt = await repo.startStage(a.id, j.id, "website");
    await repo.finishStage(a.id, "website", attempt, "done", { pages: 4 });
    expect(await repo.isStageDone(a.id, "website")).toBe(true);
    expect((await repo.stageStatus(a.id)).website).toBe("done");
  });

  it("stores questions, answers and versioned financial inputs", async () => {
    const a = await repo.createAudit({ businessName: "Q Co" });
    await repo.upsertQuestions(a.id, [{ key: "monthly_revenue", section: "money", question: "Monthly revenue?", inputType: "currency" }]);
    await repo.answerQuestion(a.id, "monthly_revenue", 12000, "answered");
    expect(await repo.answeredValues(a.id)).toEqual({ monthly_revenue: 12000 });
    await repo.saveFinancialInputs(a.id, { currency: "EUR" });
    await repo.saveFinancialInputs(a.id, { currency: "EUR", monthlyRevenue: 12000 });
    const fi = await repo.getFinancialInputs(a.id);
    expect(fi?.version).toBe(2);
  });

  it("creates and revokes shares", async () => {
    const a = await repo.createAudit({ businessName: "Share Co" });
    const share = await repo.createShare(a.id, "hash-abc", "Prospect X", null);
    const found = await repo.findShareByHash("hash-abc");
    expect(found?.id).toBe(share.id);
    await repo.recordShareView(share.id);
    await repo.revokeShare(a.id, share.id);
    // revoked shares are no longer resolvable through the public lookup
    expect(await repo.findShareByHash("hash-abc")).toBeNull();
    const raw = await db.one<{ revoked_at: string | null; view_count: number }>("select revoked_at, view_count from audit_shares where id = $1", [share.id]);
    expect(raw?.revoked_at).not.toBeNull();
    expect(raw?.view_count).toBe(1);
  });

  it("keeps baseline scenarios alongside simulations", async () => {
    const a = await repo.createAudit({ businessName: "Scenario Co" });
    const baseline = await repo.saveScenario(a.id, "Baseline", true, { adoption: 0.7 }, { totals: { profitMonthly: 100 } });
    await repo.saveScenario(a.id, "Simulation", false, { adoption: 1 }, { totals: { profitMonthly: 200 } });
    const all = await repo.listScenarios(a.id);
    expect(all.length).toBe(2);
    const base = all.find((s) => s.id === baseline);
    expect(base?.is_baseline).toBe(true);
  });

  it("records usage per stage", async () => {
    const a = await repo.createAudit({ businessName: "Usage Co" });
    await repo.recordUsage(a.id, { stage: "web", provider: "opencode", model: "m", inputTokens: 100, outputTokens: 10, cost: 0, durationMs: 5 });
    await repo.recordUsage(a.id, { stage: "web", provider: "opencode", model: "m", inputTokens: 50, outputTokens: 5, cost: 0, durationMs: 5 });
    const u = await repo.usageSummary(a.id);
    expect(u[0].calls).toBe(2);
    expect(u[0].input_tokens).toBe(150);
  });
});

describe("re-audit lineage", () => {
  it("stores previous_audit_id and lists prior audits of the same business", async () => {
    const first = await repo.createAudit({ businessName: "History Bakery", websiteUrl: "https://history-bakery.example" });
    const second = await repo.createAudit({ businessName: "History Bakery", websiteUrl: "https://history-bakery.example", previousAuditId: first.id });
    expect(second.previous_audit_id).toBe(first.id);
    const priors = await repo.priorAudits(second);
    expect(priors.map((p) => p.id)).toEqual([first.id]);
    await repo.createAudit({ businessName: "Unrelated Shop", websiteUrl: "https://unrelated.example" });
    const still = await repo.priorAudits(second);
    expect(still.map((p) => p.id)).toEqual([first.id]);
  });
});

describe("job claiming", () => {
  it("never hands the same job to two concurrent claimers (Postgres path)", async () => {
    // PGlite serialises transactions on one connection, so a race cannot be
    // shown there. A Postgres-style driver reserves a connection per
    // transaction, so two claimers really interleave: without the conditional
    // update both read the same queued row and run one audit twice.
    const rows: { id: string; status: string; locked_by: string | null }[] = [{ id: "job-1", status: "queued", locked_by: null }];
    let tail: Promise<unknown> = Promise.resolve();
    const raw = {
      query: async (sql: string, params: unknown[] = []) => {
        if (/^\s*update audit_jobs/i.test(sql) && /locked_at < now\(\)/i.test(sql)) return { rows: [] };
        const m = sql.match(/where id = \$1 and status = 'queued' returning \*/i);
        if (m) {
          const row = rows.find((r) => r.id === params[0] && r.status === "queued");
          if (row) Object.assign(row, { status: "running", locked_by: params[1] as string });
          return { rows: row ? [{ ...row }] : [] };
        }
        if (/^\s*select \* from audit_jobs where status = 'queued'/i.test(sql)) {
          const row = rows.find((r) => r.status === "queued");
          return { rows: row ? [{ ...row }] : [] };
        }
        return { rows: [] };
      },
      begin: async <T>(fn: (tx: { query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }> }) => Promise<T>): Promise<T> => {
        const run = tail.then(() => fn({ query: raw.query }));
        tail = run.catch(() => undefined);
        return run;
      },
    };
    const pgDb = new SqlDb("postgres", raw);
    const pgRepo = new AuditRepository(pgDb);
    const [a, b] = await Promise.all([pgRepo.claimJob("worker-a", 30), pgRepo.claimJob("worker-b", 30)]);
    expect([a, b].filter((j) => j !== null)).toHaveLength(1);
  });

  it("never hands the same job to two concurrent claimers", async () => {
    // The shared test DB may hold other queued jobs from earlier tests, so
    // assert on THIS audit's job: it must be claimed by exactly one caller.
    const audit = await repo.createAudit({ businessName: "Double Claim Co" });
    const job = await repo.enqueueJob(audit.id);
    const [a, b] = await Promise.all([repo.claimJob("worker-a", 30), repo.claimJob("worker-b", 30)]);
    const mine = [a, b].filter((j) => j?.id === job.id);
    expect(mine).toHaveLength(1);
    expect(mine[0]!.locked_by).toMatch(/^worker-[ab]$/);
  });
});
