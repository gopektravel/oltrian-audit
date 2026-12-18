/**
 * Historical comparison between two audits of the same business.
 *
 * Pure functions over customer-safe report documents. A metric appears only
 * when BOTH audits have it measured - missing data is omitted, never shown as
 * a zero or a fake improvement.
 */

import type { CustomerReport } from "../report/customer";

export interface CompareRow {
  metric: string;
  before: string;
  after: string;
  direction: "up" | "down" | "flat" | "mixed";
  /** True when the change is an improvement (higher-is-better aware). */
  improved: boolean;
}

export interface AuditComparison {
  businessName: string;
  previousDate: string;
  currentDate: string;
  rows: CompareRow[];
  improvedCount: number;
  regressedCount: number;
}

const num = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? undefined : n);

/** Compare a previous and current audit report. */
export function compareReports(previous: CustomerReport, current: CustomerReport): AuditComparison {
  const rows: CompareRow[] = [];
  const add = (metric: string, a: number | undefined, b: number | undefined, higherIsBetter: boolean, fmt: (n: number) => string = (n) => String(Math.round(n))) => {
    const x = num(a);
    const y = num(b);
    if (x === undefined || y === undefined) return;
    const direction = y > x ? "up" : y < x ? "down" : "flat";
    const improved = y === x ? false : higherIsBetter ? y > x : y < x;
    rows.push({ metric, before: fmt(x), after: fmt(y), direction, improved });
  };
  add("Monthly profit opportunity", previous.headline?.profitMonthly, current.headline?.profitMonthly, true);
  add("Hours recoverable / month", previous.headline?.hoursMonthly, current.headline?.hoursMonthly, true);
  add("Digital readiness", previous.headline?.readinessScore, current.headline?.readinessScore, true);
  add("Lighthouse performance", previous.website?.performance?.score, current.website?.performance?.score, true);
  add("LCP (ms, lower is better)", previous.website?.performance?.lcpMs, current.website?.performance?.lcpMs, false);
  add("Pages crawled", previous.website?.pagesCrawled, current.website?.pagesCrawled, true);

  const improvedCount = rows.filter((r) => r.improved).length;
  const regressedCount = rows.filter((r) => !r.improved && r.direction !== "flat").length;
  return {
    businessName: current.business.name,
    previousDate: previous.generatedAt,
    currentDate: current.generatedAt,
    rows,
    improvedCount,
    regressedCount,
  };
}

/** Specialist score deltas (0-100), only where both audits scored the same specialist. */
export function compareSpecialistScores(previous: CustomerReport, current: CustomerReport): { specialist: string; before: number; after: number }[] {
  const out: { specialist: string; before: number; after: number }[] = [];
  for (const [id, cur] of Object.entries(current.specialists)) {
    const prev = previous.specialists[id as keyof typeof previous.specialists];
    if (cur?.score !== undefined && prev?.score !== undefined) out.push({ specialist: id, before: prev.score, after: cur.score });
  }
  return out;
}
