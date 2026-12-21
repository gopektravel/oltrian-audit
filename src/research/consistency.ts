/**
 * Cross-page consistency: contradictions the crawled pages themselves
 * contain, found deterministically (no AI, no paid API).
 *
 * Only a disagreement between two measured pages is reported, each with the
 * URLs that carry each side, so a consultant can check it by opening them.
 * A single page saying something unusual is not a contradiction.
 */

import type { CrawledPage } from "./collectors/crawler";
import { makeEvidence } from "./evidence";
import type { EvidenceRecord } from "./evidence";

export interface Contradiction {
  /** What disagrees: "phone", "opening-hours", "h1", "http-links". */
  kind: string;
  /** One-line description with both sides and where each was seen. */
  detail: string;
  /** Pages carrying the first side, then the second (and more) side. */
  sides: { value: string; pages: string[] }[];
}

/** Normalise a phone to digits only so "(07) 3266 1234" equals "0732661234". */
export function normalisePhone(raw: string): string | undefined {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  // Australian local form 0X XXXX XXXX equals +61 X XXXX XXXX.
  if (d.startsWith("61") && d.length >= 10) d = `0${d.slice(2)}`;
  if (d.length < 8) return undefined;
  return d;
}

const DAY = /(mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i;

/** What a page's text says about hours: always-open, or day-based hours. */
function hoursKind(text: string): "24/7" | "weekday" | undefined {
  if (/24\s*\/\s*7|24 hours|open 24|round[- ]the[- ]clock/i.test(text)) return "24/7";
  if (DAY.test(text) && /\d{1,2}([:.]\d{2})?\s*(am|pm)?\s*[-–to]+\s*\d{1,2}/i.test(text)) return "weekday";
  return undefined;
}

function group(values: { value: string; page: string }[], kind: string): Contradiction[] {
  const by = new Map<string, string[]>();
  for (const { value, page } of values) {
    const list = by.get(value) ?? [];
    if (!list.includes(page)) list.push(page);
    by.set(value, list);
  }
  if (by.size < 2) return [];
  const sides = [...by.entries()].map(([value, pages]) => ({ value, pages }));
  return [{ kind, detail: sides.map((s) => `${s.value} on ${s.pages.join(", ")}`).join(" vs "), sides }];
}

/** Every measurable contradiction across the crawled pages. */
export function findContradictions(pages: CrawledPage[]): Contradiction[] {
  const live = pages.filter((p) => p.extracted && p.status < 400);
  const out: Contradiction[] = [];

  // Phone numbers: one business should publish one number per purpose.
  const phones: { value: string; page: string }[] = [];
  for (const p of live) {
    const x = p.extracted!;
    const all = [...x.links.tel.map((t) => t.replace(/^tel:/, "")), ...x.contactPoints.filter((c) => c.kind === "phone").map((c) => c.value)];
    for (const raw of new Set(all)) {
      const n = normalisePhone(raw);
      if (n) phones.push({ value: n, page: p.url });
    }
  }
  out.push(...group(phones, "phone"));

  // Opening hours: "24/7" on one page against weekday hours on another.
  const hours: { value: string; page: string }[] = [];
  for (const p of live) {
    const k = hoursKind(p.extracted!.textContent);
    if (k === "weekday") {
      // Day-based hours are not one value per business; only note that the
      // page states them, to compare against an always-open claim.
      hours.push({ value: "stated opening hours", page: p.url });
    } else if (k === "24/7") {
      hours.push({ value: "24/7", page: p.url });
    }
  }
  const has24 = hours.some((h) => h.value === "24/7");
  const hasStated = hours.some((h) => h.value === "stated opening hours");
  if (has24 && hasStated) {
    out.push({
      kind: "opening-hours",
      detail: `open 24/7 claimed on ${hours.filter((h) => h.value === "24/7").map((h) => h.page).join(", ")} but opening hours are listed on ${hours.filter((h) => h.value === "stated opening hours").map((h) => h.page).join(", ")}`,
      sides: [
        { value: "24/7", pages: hours.filter((h) => h.value === "24/7").map((h) => h.page) },
        { value: "stated opening hours", pages: hours.filter((h) => h.value === "stated opening hours").map((h) => h.page) },
      ],
    });
  }

  // The same H1 repeated on several distinct pages usually means copied
  // templates - worth citing only when the pages are genuinely different.
  const h1s: { value: string; page: string }[] = [];
  for (const p of live) {
    const h = p.extracted!.h1[0]?.trim().toLowerCase();
    if (h) h1s.push({ value: h, page: p.url });
  }
  const dup = new Map<string, string[]>();
  for (const { value, page } of h1s) {
    const list = dup.get(value) ?? [];
    list.push(page);
    dup.set(value, list);
  }
  for (const [value, urls] of dup) {
    if (urls.length >= 3) {
      out.push({ kind: "h1", detail: `H1 repeated on ${urls.length} pages: "${value.slice(0, 60)}"`, sides: [{ value, pages: urls }] });
    }
  }

  // Mixed http links on an https site: insecure destinations from a secure page.
  const mixed = live.filter((p) => {
    const base = (p.extracted!.url || p.url).toLowerCase();
    return base.startsWith("https://") && p.extracted!.links.internal.some((l) => l.toLowerCase().startsWith("http://"));
  });
  if (mixed.length) {
    out.push({
      kind: "http-links",
      detail: `https pages linking to http:// destinations on ${mixed.map((p) => p.url).join(", ")}`,
      sides: [{ value: "http link", pages: mixed.map((p) => p.url) }],
    });
  }

  return out;
}

/** Evidence rows for the contradictions found, one per contradiction. */
export function contradictionEvidence(pages: CrawledPage[]): EvidenceRecord[] {
  return findContradictions(pages).map((c) =>
    makeEvidence({
      collector: "consistency",
      kind: "measurement",
      claim: `Inconsistent ${c.kind}: ${c.detail}`,
      value: { kind: c.kind, sides: c.sides },
      sourceUrl: c.sides[0]?.pages[0],
      confidence: "verified",
    }),
  );
}
