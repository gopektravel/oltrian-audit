/**
 * Shared report + presentation rendering.
 * The report document is generated server-side; this module decides what a
 * customer is allowed to see (no internal notes, no commercial assessment,
 * no review internals) so internal data can never leak through the payload.
 */

import type { ReportDocument } from "./document";

export interface CustomerReport extends Omit<ReportDocument, "review"> {
  review?: { verdict: string };
}

/** Strip everything customer-unsafe. Returns a new document. */
export function toCustomerReport(doc: ReportDocument): CustomerReport {
  const { review, ...rest } = doc;
  return { ...rest, review: review ? { verdict: review.verdict } : undefined };
}

/** Sections shown in customer navigation (single numeric nav). */
export const REPORT_SECTIONS: { id: string; title: string }[] = [
  { id: "summary", title: "Executive summary" },
  { id: "business", title: "Business overview" },
  { id: "readiness", title: "Digital readiness" },
  { id: "website", title: "Website intelligence" },
  { id: "specialists", title: "Five specialist assessments" },
  { id: "opportunities", title: "Opportunities" },
  { id: "strategy", title: "Combined strategy" },
  { id: "finance", title: "Financial scenarios" },
  { id: "roadmap", title: "Roadmap" },
  { id: "evidence", title: "Evidence & limitations" },
];
