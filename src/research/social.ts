/**
 * Social presence research.
 *
 * Finds the business's social profiles independently of the website:
 *  - links on the crawled website
 *  - contact:* tags in OpenStreetMap
 *  - profile URLs from Google Places (when its API key is configured)
 *
 * Each platform gets an explicit status. An inaccessible profile is
 * "restricted" or "listed" - never "not found": absence may only be claimed
 * when research completed without any trace.
 */

import type { SocialPresence } from "../domain/types";

export const SOCIAL_PLATFORMS = ["facebook", "instagram", "linkedin", "tiktok", "youtube", "x", "pinterest", "whatsapp"] as const;

export interface SocialSource {
  platform: string;
  url: string;
  source: string;
}

/** Merge all discovered links per platform, deduplicated, keeping the source. */
export function mergeSocialSources(...lists: SocialSource[][]): Map<string, SocialSource[]> {
  const merged = new Map<string, SocialSource[]>();
  for (const list of lists) {
    for (const item of list) {
      const key = normalisePlatform(item.platform);
      const urls = merged.get(key) ?? [];
      const clean = item.url.trim();
      if (clean && !urls.some((u) => sameProfile(u.url, clean))) urls.push({ ...item, url: clean });
      merged.set(key, urls);
    }
  }
  return merged;
}

export function normalisePlatform(raw: string): string {
  const p = raw.toLowerCase();
  if (p.includes("twitter") || p === "x" || p.includes("x.com")) return "x";
  if (p.includes("whatsapp") || p.includes("wa.me")) return "whatsapp";
  for (const known of SOCIAL_PLATFORMS) if (p.includes(known)) return known;
  return p;
}

/** Same profile ignoring scheme, www, trailing slash and query. */
export function sameProfile(a: string, b: string): boolean {
  const key = (u: string) => {
    try {
      const x = new URL(u.startsWith("http") ? u : `https://${u}`);
      return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "")).toLowerCase();
    } catch {
      return u.toLowerCase();
    }
  };
  return key(a) === key(b);
}

export interface SocialOutcome {
  presence: SocialPresence[];
  summary: { found: number; restricted: number; notFound: number };
}

/**
 * Build the per-platform presence list. `checkUrl` is injectable so this stays
 * testable; it returns the HTTP status (or throws on network failure).
 */
export async function researchSocial(
  sources: Map<string, SocialSource[]>,
  opts: {
    checkUrl?: (url: string) => Promise<number>;
    platforms?: readonly string[];
  } = {},
): Promise<SocialOutcome> {
  const platforms = opts.platforms ?? SOCIAL_PLATFORMS;
  const check = opts.checkUrl ?? defaultCheck;
  const presence: SocialPresence[] = [];
  for (const platform of platforms) {
    const urls = sources.get(platform) ?? [];
    if (!urls.length) {
      presence.push({ platform, found: false, status: "not_found" });
      continue;
    }
    const primary = urls[0];
    let status: SocialPresence["status"] = "listed";
    try {
      const code = await check(primary.url);
      if (code >= 200 && code < 400) status = "verified";
      else if (code === 401 || code === 403 || code === 429 || code === 999) status = "restricted";
      else if (code === 404 || code === 410) status = "not_found";
    } catch {
      // Network failure or blocked: the listing exists, we just couldn't confirm it.
      status = "restricted";
    }
    presence.push({ platform, url: primary.url, found: true, status, source: primary.source });
  }
  const summary = {
    found: presence.filter((p) => p.found).length,
    restricted: presence.filter((p) => p.status === "restricted").length,
    notFound: presence.filter((p) => p.status === "not_found").length,
  };
  return { presence, summary };
}

/** HEAD-then-GET check with a short timeout and a browser-like UA. */
async function defaultCheck(url: string): Promise<number> {
  const target = url.startsWith("http") ? url : `https://${url}`;
  const res = await fetch(target, {
    method: "GET",
    redirect: "follow",
    headers: { "user-agent": "Mozilla/5.0 (compatible; OltrianAuditBot/1.0)" },
    signal: AbortSignal.timeout(8000),
  });
  return res.status;
}

/** Collect social sources from the three independent sources. */
export function socialSourcesFrom(opts: {
  websiteLinks?: string[];
  osm?: { platform: string; url: string }[];
  places?: { platform: string; url: string }[];
}): Map<string, SocialSource[]> {
  return mergeSocialSources(
    (opts.websiteLinks ?? []).map((url) => ({ platform: normalisePlatform(url), url, source: "website" })),
    (opts.osm ?? []).map((x) => ({ ...x, source: "OpenStreetMap" })),
    (opts.places ?? []).map((x) => ({ ...x, source: "Google Places" })),
  );
}
