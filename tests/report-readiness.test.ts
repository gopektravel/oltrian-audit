import { describe, expect, it } from "vitest";
import { buildReport } from "../src/report/document";
import type { BuildReportArgs } from "../src/report/document";
import { evaluateReport } from "../scripts/evaluate-reports";
import type { SpecialistAssessment, SpecialistId } from "../src/domain/types";

/**
 * Readiness gating and evaluator completeness: a failed, pending, degraded
 * or missing specialist must never produce a headline average over a
 * silent subset, while an optional score on a completed specialist must
 * not suppress the score either.
 */

const assessment = (specialist: SpecialistId, over: Partial<SpecialistAssessment> = {}): SpecialistAssessment =>
  ({
    specialist,
    status: "complete",
    summary: `${specialist} summary`,
    score: 70,
    strengths: [],
    weaknesses: [],
    opportunities: [],
    findings: [],
    recommendedActions: [],
    unknowns: [],
    ...over,
  }) as SpecialistAssessment;

const ALL: SpecialistId[] = ["ollie", "web", "spark", "scout", "echo"];

function argsWith(assessments: SpecialistAssessment[]): BuildReportArgs {
  return {
    auditId: "a1",
    businessName: "Example",
    websiteUrl: "https://example.org",
    language: "en",
    currency: "EUR",
    bi: {
      identity: { name: { value: "Example", confidence: "stated" }, locations: [] },
      coverage: { modules: {}, score: 0 },
    } as never,
    assessments,
    findings: [],
    synthesis: {
      executiveSummary: "Summary",
      combinedOpportunities: [],
      dependencies: [],
      conflicts: [],
      recommendedSpecialists: [],
      unnecessarySpecialists: [],
      sequencing: [],
      openQuestions: [],
    },
    review: { verdict: "pass", objections: [], coverageNotes: [] },
    reviewRounds: 1,
    financialInputs: { currency: "EUR" },
    scenarios: [
      {
        currency: "EUR",
        profile: "base",
        adoption: 0.5,
        horizonMonths: 12,
        opportunities: [],
        totals: {
          grossMonthly: 0,
          netMonthly: 0,
          profitMonthly: 0,
          cashMonthly: 0,
          capacityHoursMonthly: 0,
          implementationCost: 0,
          recurringCostMonthly: 0,
          netProfitFirstYear: 0,
          roiPercent: null,
          paybackMonths: null,
        },
        warnings: [],
        assumptions: [],
      } as never,
    ],
    questions: [],
    objectives: [],
    evidence: [],
  };
}

describe("buildReport headline readiness", () => {
  it("averages the defined scores when every specialist is complete", () => {
    const doc = buildReport(argsWith(ALL.map((id) => assessment(id, { score: id === "web" ? 60 : 70 }))));
    expect(doc.headline?.readinessScore).toBe(68); // (60 + 70*4) / 5
  });

  it("does not suppress the score when a complete specialist omits the optional score", () => {
    const doc = buildReport(argsWith(ALL.map((id) => assessment(id, id === "web" ? { score: undefined } : { score: 80 }))));
    expect(doc.headline?.readinessScore).toBe(80);
  });

  it("reports no readiness score when one specialist failed", () => {
    const doc = buildReport(argsWith(ALL.map((id) => assessment(id, id === "spark" ? { status: "failed", score: undefined } : {}))));
    expect(doc.headline?.readinessScore).toBeUndefined();
  });

  it("reports no readiness score when a specialist is missing", () => {
    const doc = buildReport(argsWith(ALL.filter((id) => id !== "echo").map((id) => assessment(id, { score: 80 }))));
    expect(doc.headline?.readinessScore).toBeUndefined();
  });

  it("treats pending/degraded/running as not complete", () => {
    for (const status of ["pending", "running", "degraded"] as const) {
      const doc = buildReport(argsWith(ALL.map((id) => assessment(id, id === "web" ? { status } : {}))));
      expect(doc.headline?.readinessScore).toBeUndefined();
    }
  });

  it("exposes per-area readiness only for completed, scored specialists", () => {
    // A failed specialist must not show a score in its area, even if a stale
    // numeric score is stored with it; a missing one is null.
    const doc = buildReport(
      argsWith([
        assessment("web", { score: 60 }),
        assessment("spark", { status: "failed", score: 40 }),
        assessment("echo", { score: 90 }),
        assessment("ollie", { score: 70 }),
      ]),
    );
    expect(doc.digitalReadiness).toEqual({ website: 60, visibility: null, communication: 90, automation: 70 });
  });
});

describe("buildReport evidence reliability", () => {
  it("labels each evidence row with its source reliability", () => {
    const args = argsWith(ALL.map((id) => assessment(id)));
    args.evidence = [
      { id: "e1", claim: "Google listing found", source_url: "https://maps.google.com/x", confidence: "verified", collector: "places", observed_at: "2026-12-21T00:00:00Z" },
      { id: "e2", claim: "Review signals: LocalBusiness 4.8 self-reported on its own site", source_url: "https://example.org", confidence: "verified", collector: "reviews", observed_at: "2026-12-21T00:00:00Z" },
    ] as never;
    const doc = buildReport(args);
    const [places, reviews] = doc.evidence;
    expect(places!.reliability).toMatchObject({ level: "independent", score: 1 });
    expect(reviews!.reliability!.score).toBeLessThan(places!.reliability!.score);
  });
});

describe("evaluateReport specialist completeness", () => {
  const docWith = (specialists: Record<string, unknown>) =>
    ({
      generatedAt: "2026-12-17T00:00:00Z",
      limitations: ["x"],
      specialists,
      opportunities: [],
      headline: {},
      finance: { scenarios: [] },
      roadmap: [],
      market: {},
      website: {},
      swot: {},
    }) as never;

  it("counts a failed specialist as incomplete and does not score it", () => {
    const ok = { status: "complete", summary: "ok", score: 70, strengths: [], weaknesses: [], actions: [], unknowns: [] };
    const ev = evaluateReport("a", "Acme", docWith({
      web: ok, spark: { ...ok, status: "failed", summary: "This area still needs a manual review." }, scout: ok, echo: ok, ollie: ok,
    }), []);
    expect(ev.completeness.missing).toContain("specialists");
    expect(ev.presentation.specialistScores).toBe(4);
  });

  it("does not crash on a missing specialist entry", () => {
    const ok = { status: "complete", summary: "ok", score: 70, strengths: [], weaknesses: [], actions: [], unknowns: [] };
    const ev = evaluateReport("a", "Acme", docWith({ web: ok, spark: ok, scout: ok, echo: ok }), []);
    expect(ev.completeness.missing).toContain("specialists");
    expect(ev.presentation.specialistScores).toBe(4);
  });

  it("marks specialists present only when all five are complete", () => {
    const ok = { status: "complete", summary: "ok", score: 70, strengths: [], weaknesses: [], actions: [], unknowns: [] };
    const ev = evaluateReport("a", "Acme", docWith({ web: ok, spark: ok, scout: ok, echo: ok, ollie: ok }), []);
    expect(ev.completeness.present).toContain("specialists");
    expect(ev.presentation.specialistScores).toBe(5);
  });
});
