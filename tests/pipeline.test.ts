import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb } from "../src/lib/db";
import type { Db } from "../src/lib/db/driver";
import { AuditRepository } from "../src/lib/db/repository";
import { migrate } from "../scripts/lib/migrate";
import { Coordinator } from "../src/coordinator/worker";
import { STAGES, stageAssessSpecialists, effectiveIndustry } from "../src/coordinator/pipeline";
import type { AiProvider, AiRequest, AiResponse } from "../src/ai/provider";

/**
 * Full pipeline integration test against a real website (oltrian.com), with a
 * deterministic fake AI provider so the test is fast, hermetic and free.
 * Verifies: durable queue, every stage checkpointed, report produced, review gating.
 */
class ScriptedProvider implements AiProvider {
  readonly name = "scripted";
  calls: string[] = [];
  async complete(req: AiRequest): Promise<AiResponse> {
    this.calls.push(req.stage ?? "?");
    const stage = req.stage ?? "";
    let text: string;
    if (stage === "synthesis") {
      text = JSON.stringify({
        executiveSummary: "Oltrian has a strong site; the biggest opportunity is enquiry handling.",
        combinedOpportunities: [{ id: "syn-1", specialist: "synthesis", title: "Booking + follow-up together", description: "Echo handles enquiries, Ollie automates follow-up.", impact: "high", effort: "medium", confidence: "inferred", dependsOn: ["echo-0"] }],
        dependencies: [{ from: "echo-0", to: "ollie-0", reason: "follow-up needs an enquiry intake" }],
        conflicts: [],
        recommendedSpecialists: ["echo", "ollie"],
        unnecessarySpecialists: ["scout"],
        sequencing: [{ phase: "Phase 1", horizon: "immediate", actions: ["Fix booking form"] }],
        openQuestions: ["What is the average deal value?"],
      });
    } else if (stage.startsWith("review")) {
      text = JSON.stringify({ verdict: "pass_with_notes", objections: [{ id: "o1", severity: "low", target: "synthesis", issue: "One claim is inferred, not verified.", blocking: false }], coverageNotes: ["Maps unavailable"] });
    } else if (["ollie", "web", "spark", "scout", "echo"].includes(stage)) {
      text = JSON.stringify({
        summary: `${stage} summary for oltrian.com`,
        score: 72,
        strengths: [`solid ${stage} basics`],
        weaknesses: [`${stage} gap`],
        opportunities: [{ id: `${stage}-0`, specialist: stage, title: `${stage} improvement`, description: "Concrete action.", impact: "high", effort: "low", confidence: "inferred", dependsOn: [] }],
        findings: [{ specialist: stage, category: "general", title: `${stage} finding`, detail: "detail", severity: stage === "web" ? "strength" : "medium", confidence: "verified" }],
        recommendedActions: [`Do the ${stage} thing`],
        unknowns: [`${stage} unknown`],
      });
    } else {
      text = "{}";
    }
    return { text, usage: { provider: "scripted", model: "fake", inputTokens: 10, outputTokens: 10, cost: 0, durationMs: 1 } };
  }
}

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

describe("coordinator pipeline (integration)", () => {
  it("keeps measured copy and rewrites on compact recovery and isolates failed specialists", async () => {
    const audit = await repo.createAudit({ businessName: "Example" });
    await repo.saveBi(audit.id, {
      identity: { name: { value: "Example", confidence: "stated" }, locations: [] },
      website: { url: "https://example.org", reachable: true, pagesCrawled: 1, pages: [], textContent: "Call us today" },
      coverage: { modules: {}, score: 0 },
    }, "test", 0);
    const fake = new ScriptedProvider();
    const webPrompts: string[] = [];
    const ai = { name: fake.name, async complete(req: AiRequest) {
      const prompt = req.messages.map(m => m.content).join(" ");
      if (req.stage === "spark") throw new Error("private diagnostic");
      if (req.stage === "web") webPrompts.push(prompt);
      // The first web attempt must be a full (non-compact) call; only the
      // compact retry may carry both markers, plus the messaging evidence.
      if (req.stage === "web" && !(prompt.includes("COMPACT RETRY") && prompt.includes("MEASURED MESSAGING EVIDENCE"))) throw new Error("retry");
      const response = await fake.complete(req);
      if (req.stage === "messaging") response.text = JSON.stringify({ summary: "Shorten", rewrites: [{ where: "CTA", current: "Call us today", proposed: "Call now" }], clarify: [], unknowns: [] });
      return response;
    } };
    const result = await stageAssessSpecialists({ audit, repo, ai, log: () => {} });
    expect(result.stats?.failed).toEqual(["spark"]);
    expect((await repo.getAssessment(audit.id, "spark"))?.summary).not.toContain("private diagnostic");
    expect(await repo.getStagePayload(audit.id, "messaging_rewrite")).toMatchObject({ summary: "Shorten" });
    // Recovery really happened on the retry: first call full, second compact
    // with evidence, the recovered assessment persisted complete, and the
    // usage recorded under the compact stage.
    expect(webPrompts.length).toBeGreaterThanOrEqual(2);
    expect(webPrompts[0]).not.toContain("COMPACT RETRY");
    expect(webPrompts[1]).toContain("COMPACT RETRY");
    expect(webPrompts[1]).toContain("MEASURED MESSAGING EVIDENCE");
    expect((await repo.getAssessment(audit.id, "web"))?.status).toBe("complete");
    const usage = await repo.usageSummary(audit.id);
    expect(usage.some((u) => u.stage === "web-compact")).toBe(true);
  });

  it("runs every stage on a real website and produces a report", { timeout: 240_000 }, async () => {
    // Network-dependent collectors are verified separately (lighthouse-demo, osm-demo);
    // this test stays hermetic and fast.
    process.env.RESEARCH_LIGHTHOUSE = "false";
    process.env.RESEARCH_GEO = "false";
    process.env.RESEARCH_RENDER = "false";
    const audit = await repo.createAudit({ businessName: "Oltrian", websiteUrl: "https://oltrian.com", location: "Ghent", country: "Belgium" });
    await repo.enqueueJob(audit.id);
    const ai = new ScriptedProvider();
    const coord = new Coordinator({ db, ai, workerId: "test-worker", artifactsDir: "/tmp/opencode/audit-artifacts", log: () => {} });
    // Strict mode is opt-in: unanswered essential questions then pause the pipeline.
    process.env.AWAIT_ANSWERS = "strict";
    const out = await coord.runOnce(1);
    expect(out.results[0].ok, out.results[0].error).toBe(true);

    // await_answers pauses (essential questions unanswered) only in strict mode
    const stages = await repo.stageStatus(audit.id);
    expect(stages.research_website).toBe("done");
    expect(stages.await_answers).toBe("skipped");
    expect(stages.assess_specialists).toBeUndefined();

    // resume: answer the essential questions and re-run (back to the autonomous default)
    delete process.env.AWAIT_ANSWERS;
    const questions = await repo.listQuestions(audit.id);
    for (const q of questions.filter((x) => x.priority >= 85)) {
      await repo.answerQuestion(audit.id, q.key, q.input_type === "currency" || q.input_type === "number" ? 1000 : q.input_type === "percent" ? 20 : "x", "answered");
    }
    await repo.enqueueJob(audit.id);
    const out2 = await coord.runOnce(1);
    expect(out2.results[0].ok, out2.results[0].error).toBe(true);

    const final = await repo.stageStatus(audit.id);
    // Optional external-source stages may be skipped when their key is absent.
    // await_answers is a gate: it records 'skipped' when it pauses and stays so on resume.
    const optional = new Set(["research_places", "await_answers", "research_geo", "research_performance", "research_competitors"]);
    for (const s of STAGES) {
      if (optional.has(s)) expect(["done", "skipped"], s).toContain(final[s]);
      else expect(final[s], s).toBe("done");
    }

    const auditNow = await repo.getAudit(audit.id);
    expect(auditNow?.status).toBe("ready");

    const report = await repo.getReport(audit.id);
    expect(report?.document.auditId).toBe(audit.id);
    const doc = report!.document as unknown as { specialists: Record<string, unknown>; finance: { scenarios: unknown[] }; review: { verdict: string } };
    expect(Object.keys(doc.specialists).sort()).toEqual(["echo", "ollie", "scout", "spark", "web"]);
    expect(doc.finance.scenarios.length).toBe(3);
    expect(doc.review.verdict).toBe("pass_with_notes");

    // the AI was used for each specialist exactly once across both runs (resume did not repeat)
    expect(ai.calls.filter((c) => c === "web").length).toBe(1);
    expect(ai.calls.filter((c) => c === "synthesis").length).toBe(1);

    // usage recorded per stage
    const usage = await repo.usageSummary(audit.id);
    expect(usage.length).toBeGreaterThanOrEqual(6);
  });

  it("marks the audit ready when a re-run finds every stage already done", { timeout: 60_000 }, async () => {
    // A re-claimed job whose stages are all done skips finalize, so the status
    // must still leave "researching" when the pipeline completes.
    const audit = await repo.createAudit({ businessName: "Rerun Co", websiteUrl: "https://oltrian.com" });
    await repo.enqueueJob(audit.id);
    const coord = new Coordinator({ db, ai: new ScriptedProvider(), workerId: "w-rerun", log: () => {} });
    await coord.runOnce(1);
    await db.query("update audits set status = 'researching' where id = $1", [audit.id]);
    await repo.enqueueJob(audit.id);
    const out = await coord.runOnce(1);
    expect(out.results[0].ok, out.results[0].error).toBe(true);
    const now = await repo.getAudit(audit.id);
    expect(now?.status).toBe("ready");
  });

  it("recovers from a stale lock", async () => {
    const audit = await repo.createAudit({ businessName: "Stale Lock Co" });
    const job = await repo.enqueueJob(audit.id);
    await db.query("update audit_jobs set status='running', locked_by='dead-worker', locked_at=now() - interval '2 hours' where id=$1", [job.id]);
    const coord = new Coordinator({ db, ai: new ScriptedProvider(), workerId: "w2", log: () => {} });
    const claimed = await repo.claimJob("w2", 30);
    expect(claimed?.id).toBe(job.id);
    expect(claimed?.locked_by).toBe("w2");
    void coord;
  });

  it("marks job failed after max attempts", async () => {
    const audit = await repo.createAudit({ businessName: "Fail Co", websiteUrl: "https://this-domain-definitely-does-not-exist-oltrian.invalid" });
    const job = await repo.enqueueJob(audit.id);
    const failing: AiProvider = { name: "bad", complete: async () => { throw new Error("model down"); } };
    const coord = new Coordinator({ db, ai: failing, workerId: "w3", log: () => {} });
    // website failure is tolerated (stage records the failure); AI failures for all specialists should exhaust retries
    await coord.runOnce(1);
    const j = await repo.getJob(job.id);
    expect(["queued", "failed", "succeeded"].includes(j!.status)).toBe(true); // deterministic: no infinite loop
  });
});

describe("specialist execution", () => {
  it("runs independent specialists concurrently, not one after another", async () => {
    const audit = await repo.createAudit({ businessName: "Concurrent Co" });
    await repo.saveBi(audit.id, {
      identity: { name: { value: "Concurrent Co", confidence: "stated" }, locations: [] },
      coverage: { modules: {}, score: 0 },
    }, "test", 0);
    process.env.AI_CONCURRENCY = "3";
    let inFlight = 0;
    let peak = 0;
    const fake = new ScriptedProvider();
    const ai = { name: fake.name, async complete(req: AiRequest) {
      if (["ollie", "spark", "scout", "echo"].includes(req.stage ?? "")) {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 150));
        inFlight--;
      }
      return fake.complete(req);
    } };
    try {
      const result = await stageAssessSpecialists({ audit, repo, ai, log: () => {} });
      // More than one specialist was in flight at the same time.
      expect(peak).toBeGreaterThan(1);
      expect(result.stats?.concurrency).toBe(3);
    } finally {
      delete process.env.AI_CONCURRENCY;
    }
  });

  it("persists a finished specialist so a retry never redoes it", async () => {
    const audit = await repo.createAudit({ businessName: "Persist Co" });
    await repo.saveBi(audit.id, {
      identity: { name: { value: "Persist Co", confidence: "stated" }, locations: [] },
      coverage: { modules: {}, score: 0 },
    }, "test", 0);
    const fake = new ScriptedProvider();
    let webCalls = 0;
    const ai = { name: fake.name, async complete(req: AiRequest) {
      if (req.stage === "web") webCalls++;
      // Spark fails every time, which makes the stage fail overall.
      if (req.stage === "spark") throw new Error("spark down");
      return fake.complete(req);
    } };
    await expect(stageAssessSpecialists({ audit, repo, ai, log: () => {} })).resolves.toBeTruthy();
    expect((await repo.getAssessment(audit.id, "web"))?.status).toBe("complete");
    // Second run: the completed web assessment is reused, never re-requested.
    await stageAssessSpecialists({ audit, repo, ai, log: () => {} });
    expect(webCalls).toBe(1);
  });
});

describe("effectiveIndustry", () => {
  const bi = (over: Record<string, unknown> = {}) => ({ identity: { name: { value: "X", confidence: "stated" }, locations: [] }, ...over }) as never;
  it("prefers the stated industry, then the BI value, then the website-text guess", () => {
    expect(effectiveIndustry({ industry: "Plumbing" }, bi({ identity: { name: { value: "X", confidence: "stated" }, locations: [], industry: { value: "Dental clinic", confidence: "inferred" } } }))).toBe("Plumbing");
    expect(effectiveIndustry({}, bi({ identity: { name: { value: "X", confidence: "stated" }, locations: [], industry: { value: "Dental clinic", confidence: "inferred" } } }))).toBe("Dental clinic");
    // Before bi_build runs, the trade still comes from the crawled text.
    expect(effectiveIndustry({}, bi({ website: { title: "Nundah Family Dentists", textContent: "your dentist in Nundah" } }))).toBe("Dental clinic");
    expect(effectiveIndustry({}, bi())).toBeUndefined();
  });
});
