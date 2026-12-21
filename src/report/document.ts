/**
 * Report document: the single artifact the three views render.
 * Built deterministically from assessments, synthesis, finance and review.
 */

import { SPECIALISTS } from "../domain/types";
import type { BusinessIntelligence, FinancialInputs, ScenarioResult, SpecialistAssessment, SpecialistId } from "../domain/types";
import type { Synthesis, Review } from "../ai/analysts";
import type { FindingRow } from "../lib/db/repository";
import { rateSource } from "../research/reliability";

export const REPORT_SCHEMA_VERSION = 2;

export interface ReportSection {
  id: string;
  title: string;
  kind: "overview" | "specialist" | "finance" | "roadmap" | "evidence" | "appendix";
}

export interface ReportOpportunity {
  id: string;
  specialist: SpecialistId | "synthesis";
  title: string;
  description: string;
  impact: "high" | "medium" | "low";
  effort: "high" | "medium" | "low";
  confidence: string;
  dependsOn: string[];
  financial?: { netMonthly: number; profitMonthly: number; capacityHoursMonthly: number };
}

export interface ReportDocument {
  schemaVersion: number;
  generatedAt: string;
  auditId: string;
  business: {
    name: string;
    website?: string;
    industry?: string;
    location?: string;
    language: string;
    currency: string;
  };
  executiveSummary: string;
  headline?: {
    profitMonthly: number;
    hoursMonthly: number;
    opportunityCount: number;
    readinessScore?: number;
  };
  objectives: string[];
  strengths: string[];
  weaknesses: string[];
  digitalReadiness: { website: number | null; visibility: number | null; communication: number | null; automation: number | null };
  website?: {
    url: string;
    reachable: boolean;
    pagesCrawled: number;
    technologies: string[];
    analytics: string[];
    https?: boolean;
    metadata?: Record<string, number | boolean | undefined>;
    structuredData?: { types: string[]; errors: string[] };
    performance?: { lcpMs?: number; score?: number };
  };
  /** Local presence, visibility, AI discoverability and competitors. */
  market?: {
    maps?: { found: boolean; name?: string; rating?: number; reviewCount?: number; categories?: string[]; address?: string; hours?: string };
    reviews?: { platform: string; rating?: number; count?: number }[];
    localCompetitors?: { name: string; url?: string; reason: string }[];
    competitorComparison?: {
      rows: { metric: string; prospect: string; competitors: { name: string; value: string }[]; competitorAhead: boolean }[];
      aheadWhere: string[];
      aheadThere: string[];
      collectedAt: string;
      limitations: string[];
    };
    social?: { platform: string; url?: string; status?: string }[];
    aiVisibility?: { llmsTxt: boolean; allowed: string[]; blocked: string[]; verdict: string };
    technologyCount?: number;
  };
  specialists: Record<SpecialistId, { status?: SpecialistAssessment["status"]; summary: string; score?: number; strengths: string[]; weaknesses: string[]; actions: string[]; unknowns: string[] }>;
  opportunities: ReportOpportunity[];
  synthesis: {
    dependencies: Synthesis["dependencies"];
    conflicts: Synthesis["conflicts"];
    recommendedSpecialists: Synthesis["recommendedSpecialists"];
    unnecessarySpecialists: Synthesis["unnecessarySpecialists"];
    sequencing: Synthesis["sequencing"];
  };
  finance: {
    inputsSummary: Record<string, number | string | undefined>;
    scenarios: ScenarioResult[];
    baseline?: ScenarioResult;
    assumptions: string[];
    limitations: string[];
  };
  questions: { key: string; question: string; state: string; answer?: unknown }[];
  swot: { strengths: string[]; weaknesses: string[]; opportunities: string[]; threats: string[] };
  roadmap: { phase: string; horizon: string; actions: string[] }[];
  evidence: { id: string; claim: string; sourceUrl?: string; confidence: string; collector: string; observedAt: string; reliability?: { level: string; score: number; reason: string } }[];
  /** Optional: AI-proposed messaging rewrites (from the messaging rewrite pass). */
  messaging?: { summary: string; rewrites: { where: string; current: string; proposed: string; why: string }[]; clarify: string[]; unknowns: string[] };
  limitations: string[];
  review: { verdict: string; rounds: number; objections: { severity: string; issue: string; blocking: boolean }[] };
  contact?: { website?: string; phone?: string; email?: string };
}

export interface BuildReportArgs {
  auditId: string;
  businessName: string;
  websiteUrl?: string | null;
  industry?: string | null;
  location?: string | null;
  language: string;
  currency: string;
  bi: BusinessIntelligence;
  assessments: SpecialistAssessment[];
  findings: FindingRow[];
  synthesis: Synthesis;
  review: Review;
  reviewRounds: number;
  financialInputs: FinancialInputs;
  scenarios: ScenarioResult[];
  questions: { key: string; question: string; state: string; answer?: unknown }[];
  objectives: string[];
  evidence: { id: string; claim: string; source_url: string | null; confidence: string; collector: string; observed_at: string }[];
  /** AI-proposed messaging rewrites, when the messaging pass ran. */
  messaging?: { summary: string; rewrites: { where: string; current: string; proposed: string; why: string }[]; clarify: string[]; unknowns: string[] };
}

function specialistMap(assessments: SpecialistAssessment[]): ReportDocument["specialists"] {
  const out = {} as ReportDocument["specialists"];
  for (const a of assessments) {
    out[a.specialist] = { status: a.status, summary: a.summary, score: a.score, strengths: a.strengths, weaknesses: a.weaknesses, actions: a.recommendedActions, unknowns: a.unknowns };
  }
  return out;
}

/** Only http(s) URLs may reach the report; OSM tags are untrusted input. */
export function safeHttpUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function buildReport(args: BuildReportArgs): ReportDocument {
  const baseline = args.scenarios.find((s) => s.profile === "base") ?? args.scenarios[0];
  const allOpps = [
    ...args.assessments.flatMap((a) => a.opportunities),
    ...args.synthesis.combinedOpportunities.map((o) => ({ ...o })),
  ];
  const seen = new Set<string>();
  const opportunities: ReportOpportunity[] = allOpps
    .filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)))
    .map((o) => {
      const fin =
        baseline?.opportunities.find((f) => f.id === o.id) ??
        baseline?.opportunities.find((f) => f.specialist === o.specialist && f.title === o.title);
      return {
        id: o.id,
        specialist: o.specialist,
        title: o.title,
        description: o.description,
        impact: o.impact,
        effort: o.effort,
        confidence: o.confidence,
        dependsOn: o.dependsOn ?? [],
        financial: fin ? { netMonthly: fin.netMonthly, profitMonthly: fin.profitMonthly, capacityHoursMonthly: fin.capacityHoursMonthly } : undefined,
      };
    })
    .sort((a, b) => rank(a.impact) - rank(b.impact) || rank(a.effort) - rank(b.effort));

  const scores = args.assessments.map((a) => a.score).filter((s): s is number => s !== undefined);
  // A headline readiness average over a partial set would mislead. Only a
  // fully completed assessment may contribute: every one of the five
  // specialists present, status complete (older rows may omit status, which
  // reads as complete — same convention as completedAssessment), and no
  // assessment in a pending/running/degraded/failed state. Scores are
  // optional per assessment, so the average is over the scores that exist;
  // with full completeness but no score at all there is nothing to average.
  const bySpecialist = new Map(args.assessments.map((a) => [a.specialist, a]));
  const everySpecialistComplete =
    SPECIALISTS.every((id) => {
      const a = bySpecialist.get(id);
      return Boolean(a) && (a!.status ?? "complete") === "complete";
    }) && args.assessments.every((a) => (a.status ?? "complete") === "complete");
  const readiness = everySpecialistComplete && scores.length
    ? Math.round(scores.reduce((s, n) => s + n, 0) / scores.length)
    : undefined;

  const strengths = uniq([...args.assessments.flatMap((a) => a.strengths), ...args.findings.filter((f) => f.severity === "strength").map((f) => f.title)]).slice(0, 12);
  const weaknesses = uniq([...args.assessments.flatMap((a) => a.weaknesses), ...args.findings.filter((f) => ["critical", "high"].includes(f.severity)).map((f) => f.title)]).slice(0, 12);

  const threats = [
    ...args.synthesis.conflicts.map((c) => c.issue),
    ...args.findings.filter((f) => f.severity === "critical").map((f) => f.title),
  ].slice(0, 8);

  const limitations = uniq([
    ...(args.bi.unknowns ?? []),
    ...args.assessments.flatMap((a) => a.unknowns),
    ...args.synthesis.openQuestions,
    ...(baseline?.warnings ?? []),
    "Public research only: private systems, accounts and internal documents were not inspected.",
  ]).slice(0, 20);

  const contactPoints = args.bi.website?.contactPoints ?? [];

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    auditId: args.auditId,
    messaging: args.messaging,
    business: {
      name: args.businessName,
      website: args.websiteUrl ?? undefined,
      industry: args.industry ?? args.bi.identity.industry?.value,
      location: args.location ?? args.bi.identity.locations[0]?.value.city,
      language: args.language,
      currency: args.currency,
    },
    executiveSummary: args.synthesis.executiveSummary,
    headline: baseline
      ? {
          profitMonthly: baseline.totals.profitMonthly,
          hoursMonthly: baseline.totals.capacityHoursMonthly,
          opportunityCount: opportunities.length,
          readinessScore: readiness,
        }
      : { profitMonthly: 0, hoursMonthly: 0, opportunityCount: opportunities.length, readinessScore: readiness },
    objectives: args.objectives,
    strengths,
    weaknesses,
    digitalReadiness: {
      website: scoreOf(args.assessments, "web"),
      visibility: scoreOf(args.assessments, "spark"),
      communication: scoreOf(args.assessments, "echo"),
      automation: scoreOf(args.assessments, "ollie"),
    },
    website: args.bi.website
      ? {
          url: args.bi.website.finalUrl ?? args.bi.website.url,
          reachable: args.bi.website.reachable,
          pagesCrawled: args.bi.website.pagesCrawled,
          technologies: (args.bi.website.technologies ?? []).map((t) => t.name),
          analytics: args.bi.website.analytics ?? [],
          https: args.bi.website.https,
          metadata: args.bi.website.metadata as Record<string, number | boolean | undefined> | undefined,
          structuredData: args.bi.website.structuredData,
          performance: args.bi.website.performance
            ? { lcpMs: args.bi.website.performance.lcpMs, score: args.bi.website.performance.score }
            : undefined,
        }
      : undefined,
    market: {
      maps: args.bi.maps
        ? {
            found: args.bi.maps.found,
            name: args.bi.maps.name,
            rating: args.bi.maps.rating,
            reviewCount: args.bi.maps.reviewCount,
            categories: args.bi.maps.categories?.slice(0, 4),
            address: args.bi.maps.address,
            hours: args.bi.maps.hours,
          }
        : undefined,
      reviews: args.bi.reviews?.map((r) => ({ platform: r.platform, rating: r.rating, count: r.count })),
      localCompetitors: args.bi.competitors?.slice(0, 8).map((c) => ({ name: c.name, url: safeHttpUrl(c.url), reason: c.reason })),
      competitorComparison: args.bi.competitorComparison
        ? {
            rows: args.bi.competitorComparison.rows.map((r) => ({ metric: r.metric, prospect: r.prospect, competitors: r.competitors, competitorAhead: r.competitorAhead })),
            aheadWhere: args.bi.competitorComparison.rows.filter((r) => r.competitorAhead).map((r) => r.metric),
            aheadThere: args.bi.competitorComparison.rows.filter((r) => !r.competitorAhead).map((r) => r.metric),
            collectedAt: args.bi.competitorComparison.collectedAt,
            limitations: args.bi.competitorComparison.limitations,
          }
        : undefined,
      social: args.bi.social?.map((s) => ({ platform: s.platform, url: s.url, status: s.status })),
      aiVisibility: args.bi.website?.aiVisibility
        ? {
            llmsTxt: args.bi.website.aiVisibility.llmsTxt,
            allowed: args.bi.website.aiVisibility.aiCrawlersAllowed,
            blocked: args.bi.website.aiVisibility.aiCrawlersBlocked,
            verdict: args.bi.website.aiVisibility.verdict,
          }
        : undefined,
      technologyCount: args.bi.website?.technologies?.length,
    },
    specialists: specialistMap(args.assessments),
    opportunities,
    synthesis: {
      dependencies: args.synthesis.dependencies,
      conflicts: args.synthesis.conflicts,
      recommendedSpecialists: args.synthesis.recommendedSpecialists,
      unnecessarySpecialists: args.synthesis.unnecessarySpecialists,
      sequencing: args.synthesis.sequencing,
    },
    finance: {
      inputsSummary: {
        currency: args.financialInputs.currency,
        monthlyRevenue: args.financialInputs.monthlyRevenue,
        grossMargin: args.financialInputs.grossMargin,
        averageTransactionValue: args.financialInputs.averageTransactionValue,
        monthlyEnquiries: args.financialInputs.monthlyEnquiries,
        implementationCost: args.financialInputs.implementationCost,
        recurringCostMonthly: args.financialInputs.recurringCostMonthly,
      },
      scenarios: args.scenarios,
      baseline,
      assumptions: baseline?.assumptions ?? [],
      limitations: [
        "Scenarios depend on the assumptions shown; they are estimates, not guarantees.",
        "Freed time only becomes profit when redeployed or when capacity is constrained.",
        "Revenue figures are not profit unless a margin is applied.",
      ],
    },
    questions: args.questions,
    swot: {
      strengths,
      weaknesses,
      opportunities: opportunities.slice(0, 10).map((o) => o.title),
      threats,
    },
    roadmap: args.synthesis.sequencing,
    evidence: args.evidence.map((e) => ({ id: e.id, claim: e.claim, sourceUrl: e.source_url ?? undefined, confidence: e.confidence, collector: e.collector, observedAt: e.observed_at, reliability: rateSource(e.collector, e.claim) })),
    limitations,
    review: {
      verdict: args.review.verdict,
      rounds: args.reviewRounds,
      objections: args.review.objections.map((o) => ({ severity: o.severity, issue: o.issue, blocking: o.blocking })),
    },
    contact: {
      website: args.websiteUrl ?? undefined,
      phone: contactPoints.find((c) => c.kind === "phone")?.value,
      email: contactPoints.find((c) => c.kind === "email")?.value,
    },
  };
}

function rank(v: "high" | "medium" | "low"): number {
  return v === "high" ? 0 : v === "medium" ? 1 : 2;
}

function uniq(arr: string[]): string[] {
  return [...new Set(arr.filter(Boolean))];
}

function scoreOf(assessments: SpecialistAssessment[], s: SpecialistId): number | null {
  const a = assessments.find((x) => x.specialist === s);
  // A failed/pending assessment is not an assessment: never show its score.
  if (!a || (a.status ?? "complete") !== "complete") return null;
  return a.score ?? null;
}
