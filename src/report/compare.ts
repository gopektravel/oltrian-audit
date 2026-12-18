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

/**
 * Were financial figures actually computed? When no opportunity carries any
 * input, the engine could not measure anything and its zeros are placeholders,
 * not results - comparing them would invent a "regression".
 */
function hasFinancialInputs(r: CustomerReport): boolean {
  const scenario = r.finance?.scenarios?.find((s) => s.profile === "base") ?? r.finance?.scenarios?.[0];
  if (scenario) return scenario.opportunities.some((o) => Object.keys(o.inputs ?? {}).length > 0);
  return (r.headline?.profitMonthly ?? 0) !== 0 || (r.headline?.hoursMonthly ?? 0) !== 0;
}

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
  // Money and hours only when BOTH audits had financial inputs - otherwise the
  // zero would be a placeholder, and showing it as a drop would be false.
  const fin = hasFinancialInputs(previous) && hasFinancialInputs(current);
  add("Monthly profit opportunity", fin ? previous.headline?.profitMonthly : undefined, fin ? current.headline?.profitMonthly : undefined, true);
  add("Hours recoverable / month", fin ? previous.headline?.hoursMonthly : undefined, fin ? current.headline?.hoursMonthly : undefined, true);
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

/**
 * The audit to compare against: the newest earlier audit of the same business
 * that actually has a report. Earlier audits without a report must not hide an
 * older one that does.
 */
export async function selectPreviousReport(
  repo: { getReport(id: string): Promise<unknown | null> },
  current: { id: string; created_at: string; business_name: string; website_url: string | null },
  priorAudits: (a: { id: string; business_name: string; website_url: string | null }) => Promise<{ id: string; created_at: string }[]>,
): Promise<{ id: string } | null> {
  const priors = (await priorAudits(current)).filter((p) => p.id !== current.id && p.created_at < current.created_at);
  for (const p of priors) {
    const report = await repo.getReport(p.id);
    if (report) return { id: p.id };
  }
  return null;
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
