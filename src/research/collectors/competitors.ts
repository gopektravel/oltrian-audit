/**
 * Competitor survey: measure each comparable nearby business with the same
 * collectors used for the prospect, so every comparison cell is like-for-like.
 *
 * Bounded and polite: a small page budget per competitor, one at a time, and
 * every failure degrades to "not measured" instead of aborting the audit.
 */

import type { CompetitorComparison } from "../../domain/types";
import { crawlWebsite } from "./crawler";
import { runLighthouse } from "./lighthouse";
import { validateStructuredData } from "../extract/structured-data";
import { validateTargetUrl } from "../net/safe-fetch";
import { buildCompetitorComparison, isComparable, type CompetitorMeasures, type ProspectMeasures } from "../competitors";

export interface SurveyOptions {
  prospectName: string;
  prospectCategory?: string;
  /** The prospect's own brand/chain, if known - same-brand branches are excluded. */
  prospectBrand?: string;
  candidates: { name: string; url?: string; category?: string; distanceKm?: number; brand?: string }[];
  maxCompetitors?: number;
  maxPages?: number;
  lighthouse?: boolean;
  log?: (m: string) => void;
}

export async function surveyCompetitors(opts: SurveyOptions): Promise<CompetitorMeasures[]> {
  const seen = new Set<string>();
  const picked = opts.candidates
    .filter((c) => c.url && isComparable({ name: c.name, category: c.category, distanceKm: c.distanceKm, prospectName: opts.prospectName, prospectCategory: opts.prospectCategory, brand: c.brand, prospectBrand: opts.prospectBrand }))
    // One entry per business: duplicate OSM elements and repeated websites collapse.
    .filter((c) => {
      const key = `${c.name.toLowerCase()}|${c.url!.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, opts.maxCompetitors ?? 3);
  const out: CompetitorMeasures[] = [];
  for (const c of picked) {
    // OSM website tags are community-editable input: only http(s) public URLs
    // may reach the crawler or Lighthouse.
    let url: string;
    try {
      url = validateTargetUrl(c.url!).toString();
    } catch (e) {
      opts.log?.(`competitor survey skipped ${c.name}: unsafe URL (${(e as Error).message})`);
      continue;
    }
    const m: CompetitorMeasures = { name: c.name, url, distanceKm: c.distanceKm, category: c.category, sources: [url] };
    try {
      opts.log?.(`competitor survey: ${c.name} (${url})`);
      const crawl = await crawlWebsite(url, {
        maxPages: opts.maxPages ?? 6,
        concurrency: 1,
        timeoutMs: 20_000,
        render: false,
      });
      m.reachable = crawl.reachable;
      m.pagesCrawled = crawl.pages.length;
      const home = crawl.pages[0]?.extracted;
      if (home) {
        m.hasBooking = home.forms.hasBooking;
        m.hasContactForm = home.forms.hasContactForm;
        const sd = validateStructuredData(home.jsonLd.raw, {});
        m.hasStructuredData = sd.hasLocalBusiness;
        m.a11yViolations = crawl.pages[0]?.a11y?.reduce((n, v) => n + v.nodes, 0);
        m.servicePages = crawl.pages.filter((p) => /service|dienst|product|werk/i.test(p.url)).length;
      }
      if (opts.lighthouse !== false && crawl.reachable) {
        const lh = await runLighthouse(url, { cwd: process.cwd() }).catch(() => null);
        if (lh?.scores) m.lighthouse = { performance: lh.scores.performance, seo: lh.scores.seo, accessibility: lh.scores.accessibility };
      }
    } catch (e) {
      opts.log?.(`competitor survey failed for ${c.name}: ${(e as Error).message}`);
    }
    out.push(m);
  }
  return out;
}

/** Survey + assemble the comparison stored on the BI record. */
export async function researchCompetitors(prospect: ProspectMeasures & { category?: string }, candidates: SurveyOptions["candidates"], opts: { lighthouse?: boolean; log?: (m: string) => void } = {}): Promise<CompetitorComparison> {
  const measured = await surveyCompetitors({ prospectName: prospect.name, prospectCategory: prospect.category, candidates, lighthouse: opts.lighthouse, log: opts.log });
  return buildCompetitorComparison(prospect, measured, new Date().toISOString());
}
