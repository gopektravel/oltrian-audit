/**
 * Google Maps link resolution.
 *
 * A Maps link (full or shortened) carries the business name and coordinates in
 * its URL. We resolve redirects safely and parse them, so an operator can start
 * an audit from one link instead of typing name and location.
 */

import { safeFetch } from "../net/safe-fetch";

export interface MapsPlace {
  name?: string;
  lat?: number;
  lng?: number;
}

/**
 * Parse a Google Maps URL of the shape
 *   https://www.google.com/maps/place/Bakkerij+Van+Damme/@51.20,3.22,17z/...
 * or .../maps?q=... . Returns null when nothing recognisable is present.
 */
export function parseMapsPlace(rawUrl: string): MapsPlace | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (!/(^|\.)google\.[a-z.]+$/i.test(u.hostname) && !u.hostname.endsWith("goo.gl")) return null;
  const path = decodeURIComponent(u.pathname);
  const out: MapsPlace = {};
  const place = path.match(/\/maps\/place\/([^/@]+)/);
  if (place) out.name = place[1].replace(/\+/g, " ").trim();
  const at = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) {
    out.lat = Number(at[1]);
    out.lng = Number(at[2]);
  }
  if (!out.name && u.searchParams.get("q")) out.name = u.searchParams.get("q")!.split(",")[0].trim();
  return out.name || out.lat !== undefined ? out : null;
}

/**
 * Follow a Maps link (short links redirect to the full URL) and parse the
 * destination. Uses safeFetch, so SSRF rules and redirect limits apply.
 */
export async function resolveMapsLink(
  rawUrl: string,
  opts: { fetchImpl?: (url: string) => Promise<{ finalUrl: string }> } = {},
): Promise<MapsPlace | null> {
  const direct = parseMapsPlace(rawUrl);
  if (direct?.name && direct.lat !== undefined) return direct;
  try {
    const res = opts.fetchImpl ? await opts.fetchImpl(rawUrl) : await safeFetch(rawUrl, { timeoutMs: 10_000, maxBytes: 500_000 });
    return parseMapsPlace(res.finalUrl) ?? direct;
  } catch {
    return direct;
  }
}
