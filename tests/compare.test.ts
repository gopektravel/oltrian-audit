import { describe, expect, it } from "vitest";
import { compareReports, compareSpecialistScores } from "../src/report/compare";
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
