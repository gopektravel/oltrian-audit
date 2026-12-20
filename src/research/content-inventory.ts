/**
 * Content inventory: what the crawled pages actually cover.
 *
 * Groups the already-fetched pages into the kinds a consultant asks about -
 * service or product pages, pricing, contact, booking, about, blog/news -
 * from measured signals (URL path, title, headings, forms, words), never
 * from assumptions. This is what lets the specialists talk about the
 * business's offer and positioning without a paid search API.
 */

import type { CrawledPage } from "./collectors/crawler";

export type PageKind = "service" | "pricing" | "contact" | "booking" | "about" | "blog" | "other";

export interface ContentInventory {
  pages: { url: string; title?: string; kind: PageKind; words: number }[];
  counts: Record<PageKind, number>;
  /** Distinct service/product page titles, deduplicated. */
  services: string[];
  hasPricing: boolean;
  hasBlog: boolean;
  /** Total words across all pages. */
  words: number;
}

const KIND_PATTERNS: [PageKind, RegExp][] = [
  ["pricing", /pric|tarif|cost|quote|rates?|kosten|prijzen/i],
  ["booking", /book|afspraak|appointment|reserv|agenda|schedule/i],
  ["contact", /contact|reach|find-us|location|address|bel-ons|call/i],
  ["about", /about|over-ons|team|story|histo|who-we-are|mission/i],
  ["blog", /blog|news|nieuws|article|insight|resources?|guide/i],
  ["service", /service|dienst|product|werk|solution|offering|treatment|behandeling|repair|install|plumb|drain|heating|electric|dental|clean|maintenance/i],
];

/** Classify one page from its URL, title and H1s. */
export function pageKind(page: CrawledPage): PageKind {
  const x = page.extracted;
  const hay = [page.url.replace(/https?:\/\/[^/]+/, ""), x?.title ?? "", ...(x?.h1 ?? [])].join(" ");
  // A booking form is a signal, not a verdict: a service page with a booking
  // widget is still a service page. Only an otherwise unclassified page with
  // a booking form is a booking page.
  for (const [kind, re] of KIND_PATTERNS) if (re.test(hay)) return kind;
  if (x?.forms.hasBooking) return "booking";
  return "other";
}

/** Build the inventory from the pages already crawled in this audit. */
export function contentInventory(pages: CrawledPage[]): ContentInventory {
  const counts: Record<PageKind, number> = { service: 0, pricing: 0, contact: 0, booking: 0, about: 0, blog: 0, other: 0 };
  const listed = pages.map((p) => {
    const kind = pageKind(p);
    counts[kind]++;
    return { url: p.url, title: p.extracted?.title, kind, words: p.extracted?.wordCount ?? 0 };
  });
  const services = [...new Set(listed.filter((p) => p.kind === "service" && p.title).map((p) => p.title!.trim()))].slice(0, 20);
  return {
    pages: listed,
    counts,
    services,
    hasPricing: counts.pricing > 0,
    hasBlog: counts.blog > 0,
    words: listed.reduce((n, p) => n + p.words, 0),
  };
}

/** One-line summary for the evidence store and the dossier. */
export function inventoryClaim(inv: ContentInventory): string {
  const parts = (Object.entries(inv.counts) as [PageKind, number][]).filter(([, n]) => n > 0).map(([k, n]) => `${k} ${n}`);
  return `Content inventory: ${parts.join(", ")}; ${inv.words} words total${inv.services.length ? `; service pages: ${inv.services.slice(0, 3).join(" | ")}` : ""}`;
}
