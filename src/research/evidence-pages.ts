/**
 * Per-page evidence: every crawled page becomes its own independently
 * citable observation instead of one aggregate "N pages crawled" row.
 *
 * Only measured facts are recorded (status, load time, word count, H1,
 * forms, missing alt text, contact points), one page at a time, and pages
 * without anything worth citing are skipped so the evidence list grows in
 * value, not just in length.
 */

import type { CrawledPage } from "./collectors/crawler";
import { makeEvidence } from "./evidence";
import type { EvidenceRecord } from "./evidence";
import type { CrawlResult } from "./collectors/crawler";

/** Kinds whose coverage means the crawl has seen everything a buyer would. */
const COVERED = ["service", "pricing", "contact", "booking", "about"] as const;

/**
 * Whether the crawl has enough: every navigational kind covered and at
 * least one service page. Reads the measured inventory, not a guess.
 */
export function researchSatisfied(crawl: Pick<CrawlResult, "pages" | "reachable">, inventory: { counts: Record<string, number> }): boolean {
  if (!crawl.reachable || crawl.pages.length === 0) return false;
  return COVERED.every((kind) => (inventory.counts[kind] ?? 0) > 0) && (inventory.counts.service ?? 0) > 0;
}

/**
 * The next gap to fill, in the order a consultant would: offer first, then
 * how to buy, then how to reach, then who they are. `undefined` when the
 * crawl is already satisfied or nothing is left to try.
 */
export function nextResearchGap(inventory: { counts: Record<string, number> }): string | undefined {
  const order = ["service", "pricing", "booking", "contact", "about"] as const;
  return order.find((kind) => (inventory.counts[kind] ?? 0) === 0);
}

/** Measurements on one page that a consultant would actually cite. */
export function pageEvidence(page: CrawledPage): EvidenceRecord | null {
  const x = page.extracted;
  const facts: string[] = [];
  if (!x) return null;
  if (x.h1.length === 0) facts.push("no H1");
  else facts.push(`H1 "${x.h1[0]!.slice(0, 80)}"`);
  if (x.images.missingAlt > 0) facts.push(`${x.images.missingAlt}/${x.images.total} images without alt text`);
  if (x.forms.hasBooking) facts.push("booking form");
  if (x.forms.hasContactForm) facts.push("contact form");
  if (x.forms.hasNewsletter) facts.push("newsletter form");
  const phones = [...new Set([...x.links.tel, ...x.contactPoints.filter((c) => c.kind === "phone").map((c) => c.value)])];
  const emails = [...new Set([...x.links.mailto.map((m) => m.replace(/^mailto:/, "")), ...x.contactPoints.filter((c) => c.kind === "email").map((c) => c.value)])];
  if (phones.length) facts.push(`phone ${phones[0]}`);
  if (emails.length) facts.push(`email ${emails[0]}`);
  if (x.lang) facts.push(`lang ${x.lang}`);
  if (!x.viewport) facts.push("no viewport meta (not mobile-ready)");
  // A thin page or a failure is worth citing; a plain healthy page is not
  // unless it carries at least one of the facts above.
  const notable = page.status >= 400 || x.wordCount < 120 || facts.some((f) => /no H1|without alt|form|phone|email|no viewport/.test(f));
  if (!notable) return null;
  return makeEvidence({
    collector: "page",
    kind: "page",
    claim: `${page.url} - HTTP ${page.status}, ${Math.round(page.loadMs)} ms, ${x.wordCount} words: ${facts.join(", ")}`,
    value: {
      status: page.status,
      loadMs: Math.round(page.loadMs),
      bytes: page.bytes,
      words: x.wordCount,
      h1: x.h1,
      imagesMissingAlt: x.images.missingAlt,
      forms: x.forms,
      lang: x.lang,
      viewport: x.viewport,
    },
    sourceUrl: page.url,
    confidence: "verified",
  });
}

/** All notable pages, deduplicated by the evidence store on insert. */
export function pageEvidenceBatch(pages: CrawledPage[]): EvidenceRecord[] {
  return pages.map(pageEvidence).filter((e): e is EvidenceRecord => e !== null);
}
