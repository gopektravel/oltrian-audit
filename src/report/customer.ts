/**
 * Shared report + presentation rendering.
 *
 * The customer payload is an explicit ALLOWLIST, not a denylist: only fields
 * chosen here can ever reach a customer. Internal notes, commercial assessment,
 * review internals, raw question answers and financial inputs stay server-side.
 */

import type { ReportDocument } from "./document";
import { SPECIALISTS } from "../domain/types";

export function completedAssessment(s?: ReportDocument["specialists"]["web"]) {
  // Older documents omitted status and stored provider errors in the summary.
  // Guard the field: legacy/partial stored objects may lack a string summary.
  return Boolean(
    s &&
    (s.status ?? "complete") === "complete" &&
    typeof s.summary === "string" &&
    !s.summary.startsWith("Assessment failed:")
  );
}

export interface CustomerReport {
  schemaVersion: number;
  generatedAt: string;
  business: Pick<ReportDocument["business"], "name" | "website" | "industry" | "location" | "language" | "currency">;
  executiveSummary: string;
  headline?: ReportDocument["headline"];
  objectives: string[];
  strengths: string[];
  weaknesses: string[];
  digitalReadiness: ReportDocument["digitalReadiness"];
  website?: ReportDocument["website"];
  market?: ReportDocument["market"];
  specialists: ReportDocument["specialists"];
  messaging?: ReportDocument["messaging"];
  opportunities: ReportDocument["opportunities"];
  synthesis: Pick<ReportDocument["synthesis"], "sequencing" | "recommendedSpecialists" | "unnecessarySpecialists" | "dependencies" | "conflicts">;
  finance: {
    currency: string;
    scenarios: ReportDocument["finance"]["scenarios"];
    baseline?: ReportDocument["finance"]["baseline"];
    assumptions: string[];
    limitations: string[];
  };
  swot: ReportDocument["swot"];
  roadmap: ReportDocument["roadmap"];
  evidence: ReportDocument["evidence"];
  limitations: string[];
  contact?: ReportDocument["contact"];
}

/**
 * Strip everything customer-unsafe. Only the fields listed here are copied.
 * Deliberately excluded: review internals, finance.inputsSummary, question answers,
 * internal notes, commercial assessment.
 */
export function toCustomerReport(doc: ReportDocument): CustomerReport {
  const specialists = {} as CustomerReport["specialists"];
  for (const id of SPECIALISTS) {
    const s = doc.specialists?.[id];
    specialists[id] = completedAssessment(s) ? s : {
      status: "failed", summary: "This area still needs a manual review.",
      strengths: [], weaknesses: [], actions: [], unknowns: [],
    };
  }
  return {
    schemaVersion: doc.schemaVersion,
    generatedAt: doc.generatedAt,
    business: {
      name: doc.business.name,
      website: doc.business.website,
      industry: doc.business.industry,
      location: doc.business.location,
      language: doc.business.language,
      currency: doc.business.currency,
    },
    executiveSummary: doc.executiveSummary,
    headline: doc.headline,
    objectives: doc.objectives,
    strengths: doc.strengths,
    weaknesses: doc.weaknesses,
    digitalReadiness: doc.digitalReadiness,
    website: doc.website,
    market: doc.market,
    specialists,
    messaging: doc.messaging,
    opportunities: doc.opportunities,
    synthesis: {
      sequencing: doc.synthesis.sequencing,
      recommendedSpecialists: doc.synthesis.recommendedSpecialists,
      unnecessarySpecialists: doc.synthesis.unnecessarySpecialists,
      dependencies: doc.synthesis.dependencies,
      // Trade-offs between specialists are customer-relevant strategy.
      conflicts: doc.synthesis.conflicts,
    },
    finance: {
      currency: doc.finance.scenarios[0]?.currency ?? doc.business.currency,
      scenarios: doc.finance.scenarios,
      baseline: doc.finance.baseline,
      assumptions: doc.finance.assumptions,
      limitations: doc.finance.limitations,
    },
    swot: doc.swot,
    roadmap: doc.roadmap,
    evidence: doc.evidence,
    limitations: doc.limitations,
    contact: doc.contact,
  };
}

/** Sections shown in customer navigation (single numeric nav). */
export const REPORT_SECTIONS: { id: string; title: string }[] = [
  { id: "summary", title: "Executive summary" },
  { id: "business", title: "Business overview" },
  { id: "readiness", title: "Digital readiness" },
  { id: "website", title: "Website intelligence" },
  { id: "market", title: "Market & visibility" },
  { id: "specialists", title: "Specialist assessments" },
  { id: "opportunities", title: "Opportunities" },
  { id: "strategy", title: "Combined strategy" },
  { id: "finance", title: "Financial scenarios" },
  { id: "roadmap", title: "Roadmap" },
  { id: "evidence", title: "Evidence & limitations" },
];
