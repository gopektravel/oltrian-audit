import { describe, expect, it } from "vitest";
import { compareReports, compareSpecialistScores, selectPreviousReport } from "../src/report/compare";
import type { CustomerReport } from "../src/report/customer";

const report = (over: Partial<CustomerReport> = {}): CustomerReport =>
  ({
    schemaVersion: 2,
    generatedAt: "2026-12-17T00:00:00Z",
    business: { name: "Bakkerij Van Damme", language: "nl", currency: "EUR" },
    executiveSummary: "",
    headline: { profitMonthly: 1000, hoursMonthly: 20, opportunityCount: 5, readinessScore: 50 },
    website: { url: "https://x.be", reachable: true, pagesCrawled: 8, technologies: [], analytics: [], performance: { score: 60, lcpMs: 3000 } } as never,
    specialists: { web: { summary: "", score: 60, strengths: [], weaknesses: [], actions: [], unknowns: [] } },
    finance: { currency: "EUR", scenarios: [{ profile: "base", adoption: 0.7, horizonMonths: 12, opportunities: [{ id: "o1", inputs: { visitors: 100 } }], totals: {} }], assumptions: [], limitations: [] },
    ...over,
  }) as unknown as CustomerReport;

describe("audit history comparison", () => {
  it("marks improvements using each metric's direction", () => {
    const before = report();
    const after = report({
      generatedAt: "2026-12-18T00:00:00Z",
      headline: { profitMonthly: 1500, hoursMonthly: 10, opportunityCount: 5, readinessScore: 70 },
      website: { url: "https://x.be", reachable: true, pagesCrawled: 8, technologies: [], analytics: [], performance: { score: 80, lcpMs: 2000 } } as never,
    });
    const cmp = compareReports(before, after);
    const by = (m: string) => cmp.rows.find((r) => r.metric === m)!;
    expect(by("Monthly profit opportunity").improved).toBe(true);
    expect(by("Hours recoverable / month").improved).toBe(false); // 20 -> 10 is a drop (higher is better)
    expect(by("LCP (ms, lower is better)").improved).toBe(true); // 3000 -> 2000 is better
    expect(by("Lighthouse performance").direction).toBe("up");
    expect(cmp.improvedCount).toBe(4);
  });
  it("omits metrics that are not measured on both sides", () => {
    const cmp = compareReports(report({ headline: undefined }), report());
    expect(cmp.rows.find((r) => r.metric === "Monthly profit opportunity")).toBeUndefined();
  });
  it("compares specialist scores only when both exist", () => {
    const s = compareSpecialistScores(report(), report({ specialists: { web: { summary: "", score: 75, strengths: [], weaknesses: [], actions: [], unknowns: [] } } as never }));
    expect(s).toEqual([{ specialist: "web", before: 60, after: 75 }]);
  });
});

describe("selecting the previous report", () => {
  const current = { id: "now", created_at: "2026-12-18T00:00:00Z", business_name: "Oltrian", website_url: "https://oltrian.com/" };
  const repo = (withReport: string[]) => ({ getReport: async (id: string) => (withReport.includes(id) ? { id } : null) });
  it("skips a newer earlier audit without a report instead of giving up", async () => {
    const priors = async () => [
      { id: "newer-no-report", created_at: "2026-12-17T10:00:00Z" },
      { id: "older-with-report", created_at: "2026-12-17T08:00:00Z" },
    ];
    const picked = await selectPreviousReport(repo(["older-with-report"]), current, priors);
    expect(picked?.id).toBe("older-with-report");
  });
  it("never picks a later audit or the audit itself", async () => {
    const priors = async () => [
      { id: "later", created_at: "2026-12-19T00:00:00Z" },
      { id: "now", created_at: "2026-12-18T00:00:00Z" },
    ];
    expect(await selectPreviousReport(repo(["later", "now"]), current, priors)).toBeNull();
  });
});

describe("unmeasured numbers are never regressions", () => {
  it("omits money and hours when the later audit had no financial inputs", () => {
    const measured = report();
    const noInputs = report({
      generatedAt: "2026-12-18T00:00:00Z",
      headline: { profitMonthly: 0, hoursMonthly: 0, opportunityCount: 5, readinessScore: 54 },
      finance: { currency: "EUR", scenarios: [{ profile: "base", adoption: 0.7, horizonMonths: 12, opportunities: [{ id: "o1", inputs: {} }], totals: {} }], assumptions: [], limitations: [] } as never,
    });
    const cmp = compareReports(measured, noInputs);
    expect(cmp.rows.find((r) => r.metric === "Monthly profit opportunity")).toBeUndefined();
    expect(cmp.rows.find((r) => r.metric === "Hours recoverable / month")).toBeUndefined();
    // Non-financial metrics still compare normally.
    expect(cmp.rows.find((r) => r.metric === "Pages crawled")).toBeDefined();
  });
});
