/**
 * Report quality evaluation (Phase 17).
 *
 * Scores every completed audit report on a fixed rubric so improvements are
 * measurable instead of assumed:
 *   evidence    - research breadth (distinct collectors) and depth (items)
 *   honesty     - limitations present; no revenue-as-profit; capacity not as cash
 *   specificity - recommendations that name something concrete, not boilerplate
 *   completeness- which of the product's sections actually made it into the report
 *   presentation- headline, roadmap, specialist scores
 *
 * Read-only. Run while the dev server is stopped (PGlite is single-process).
 * Usage: npx tsx scripts/evaluate-reports.ts [--json]
 */
import { openDbForScript } from "./lib/open-db";
import { SPECIALISTS } from "../src/domain/types";
import { completedAssessment } from "../src/report/customer";
import { AuditRepository } from "../src/lib/db/repository";
import type { ReportDocument } from "../src/report/document";

const GENERIC = [/improve your (website|online presence)/i, /use social media/i, /focus on marketing/i, /be more visible/i, /increase (your )?(sales|revenue|marketing)/i, /communicate (better|more)/i];
const SECTIONS: [string, (d: ReportDocument) => boolean][] = [
  ["market", (d) => Boolean(d.market?.maps?.found || d.market?.reviews?.length || d.market?.competitorComparison)],
  ["competitor comparison", (d) => Boolean(d.market?.competitorComparison?.rows.length)],
  ["social", (d) => Boolean(d.market?.social?.length)],
  ["ai visibility", (d) => Boolean(d.market?.aiVisibility)],
  ["website measurements", (d) => Boolean(d.website?.performance?.score !== undefined)],
  ["structured data", (d) => Boolean(d.website?.structuredData)],
  ["specialists", (d) => SPECIALISTS.every(id => completedAssessment(d.specialists?.[id]))],
  ["financial scenarios", (d) => (d.finance?.scenarios?.length ?? 0) >= 3],
  ["roadmap", (d) => (d.roadmap?.length ?? 0) > 0],
  ["swot", (d) => Boolean(d.swot)],
];

export interface ReportEvaluation {
  auditId: string;
  businessName: string;
  generatedAt: string;
  evidence: { collectors: string[]; items: number; sourced: number; score: number };
  honesty: { score: number; problems: string[] };
  specificity: { generic: number; total: number; score: number };
  completeness: { present: string[]; missing: string[]; score: number };
  presentation: { score: number; headline: boolean; specialistScores: number };
  overall: number;
}

export function evaluateReport(auditId: string, businessName: string, d: ReportDocument, evidenceRows: { collector: string; source_url?: string | null }[]): ReportEvaluation {
  const collectors = [...new Set(evidenceRows.map((e) => e.collector))];
  const items = evidenceRows.length;
  // Independently sourced observations: a row with its own public source URL.
  // Row count alone is gameable; a claim you can check at its source is not.
  const sourced = evidenceRows.filter((e) => typeof e.source_url === "string" && /^https?:\/\//.test(e.source_url)).length;
  // Breadth matters most: 6 distinct collectors and 20 independently sourced
  // items is a full pass. Unsourced rows still count a little (they are real
  // measurements) but can never reach the top of this dimension alone.
  const evidenceScore = Math.min(1, collectors.length / 6) * 0.6 + Math.min(1, sourced / 20) * 0.3 + Math.min(1, items / 20) * 0.1;

  const problems: string[] = [];
  if (!(d.limitations?.length > 0)) problems.push("no limitations disclosed");
  const base = d.finance?.scenarios?.find((s) => s.profile === "base") ?? d.finance?.scenarios?.[0];
  if (base) {
    if (base.totals.profitMonthly > base.totals.grossMonthly + 0.01) problems.push("profit exceeds gross (revenue counted as profit)");
    if (base.totals.cashMonthly > base.totals.profitMonthly + 0.01 && !base.warnings.some((w) => /capacity/i.test(w))) problems.push("cash without a capacity explanation");
    if (!base.warnings.length) problems.push("scenario has no warnings (assumptions undocumented)");
  }
  const honestyScore = Math.max(0, 1 - problems.length * 0.34);

  // Grounding: a summary that names a Google listing, review rating or star
  // count while the audit collected no Maps presence and no reviews is an
  // unsupported assertion - the exact failure the adversarial review caught
  // on a real report that otherwise scored well.
  const hasMaps = Boolean(d.market?.maps?.found);
  const hasReviews = Boolean(d.market?.reviews?.length);
  const summaries = Object.values(d.specialists ?? {}).filter(Boolean).map((s) => s.summary ?? "").join(" ");
  const ungrounded = !hasMaps && /google (listing|business profile|maps)|review (rating|count)|star rating|\d+(\.\d+)? stars/i.test(summaries);
  if (ungrounded) problems.push("asserts Google listing or review metrics that were never collected");
  const groundingScore = ungrounded ? 0.5 : 1;

  const recs = [...Object.values(d.specialists ?? {}).filter(Boolean).flatMap((s) => s.actions ?? []), ...(d.opportunities ?? []).map((o) => o.title)];
  const generic = recs.filter((r) => GENERIC.some((g) => g.test(r))).length;
  const specificityScore = recs.length ? 1 - generic / recs.length : 0;

  const present = SECTIONS.filter(([, f]) => f(d)).map(([k]) => k);
  const missing = SECTIONS.filter(([, f]) => !f(d)).map(([k]) => k);
  const completenessScore = present.length / SECTIONS.length;

  const specialistScores = SPECIALISTS.filter(id => completedAssessment(d.specialists?.[id]) && Number.isFinite(d.specialists[id].score)).length;
  const presentationScore = (d.headline ? 0.4 : 0) + (specialistScores / 5) * 0.4 + ((d.roadmap?.length ?? 0) > 0 ? 0.2 : 0);

  const overall = evidenceScore * 0.25 + honestyScore * 0.2 + groundingScore * 0.05 + specificityScore * 0.2 + completenessScore * 0.2 + presentationScore * 0.1;
  return {
    auditId,
    businessName,
    generatedAt: d.generatedAt,
    evidence: { collectors, items, sourced, score: r2(evidenceScore) },
    honesty: { score: r2(honestyScore), problems },
    specificity: { generic, total: recs.length, score: r2(specificityScore) },
    completeness: { present, missing, score: r2(completenessScore) },
    presentation: { score: r2(presentationScore), headline: Boolean(d.headline), specialistScores },
    overall: r2(overall),
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

async function main() {
  const db = await openDbForScript();
  const repo = new AuditRepository(db);
  const rows = await db.many<{ audit_id: string; business_name: string }>(
    "select r.audit_id, a.business_name from audit_reports r join audits a on a.id = r.audit_id order by a.created_at",
  );
  const evals: ReportEvaluation[] = [];
  for (const row of rows) {
    const rep = await repo.getReport(row.audit_id);
    if (!rep) continue;
    const evidence = await repo.listEvidence(row.audit_id);
    evals.push(evaluateReport(row.audit_id, row.business_name, rep.document as unknown as ReportDocument, evidence));
  }
  await db.close();

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(evals, null, 2));
    return;
  }
  for (const e of evals) {
    console.log(`\n${e.businessName} (${e.generatedAt.slice(0, 10)}) overall ${e.overall}`);
    console.log(`  evidence ${e.evidence.score} · ${e.evidence.collectors.length} collectors, ${e.evidence.items} items (${e.evidence.sourced} sourced) [${e.evidence.collectors.join(", ")}]`);
    console.log(`  honesty ${e.honesty.score}${e.honesty.problems.length ? " - " + e.honesty.problems.join("; ") : ""}`);
    console.log(`  specificity ${e.specificity.score} · ${e.specificity.generic}/${e.specificity.total} generic`);
    console.log(`  completeness ${e.completeness.score} · missing: ${e.completeness.missing.join(", ") || "none"}`);
    console.log(`  presentation ${e.presentation.score}`);
  }
  if (evals.length) {
    const avg = evals.reduce((s, e) => s + e.overall, 0) / evals.length;
    console.log(`\n${evals.length} report(s), average ${r2(avg)}`);
  }
}

if (require.main === module) void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
