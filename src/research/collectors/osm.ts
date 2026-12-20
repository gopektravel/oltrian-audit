/**
 * OpenStreetMap intelligence - free, no registration, fair-use limits.
 *
 * - Nominatim geocoding (1 req/s, proper User-Agent required by usage policy)
 * - Overpass API: nearby businesses by category (local competition + market context)
 *
 * Policy compliance: identifiable User-Agent, low request rate, results cached in
 * the audit evidence so the same query is never repeated.
 */

import type { CompetitorSummary } from "../../domain/types";

export interface GeoPlace {
  name: string;
  category?: string;
  distanceMeters?: number;
  address?: string;
  website?: string;
  phone?: string;
  /** opening_hours tag, when the listing declares it. */
  hours?: string;
  /** Chain/operator identity from OSM tags - used to exclude same-brand branches as competitors. */
  brand?: string;
  operator?: string;
  /** Social profile URLs listed in OSM (contact:facebook, contact:instagram, ...). */
  social?: { platform: string; url: string }[];
}

export interface GeoOutcome {
  status: "done" | "unavailable" | "failed";
  location?: { lat: number; lon: number; displayName: string };
  nearby?: GeoPlace[];
  competitors?: CompetitorSummary[];
  reason?: string;
}

const UA = "OltrianAuditBot/1.0 (business audit; contact audit@oltrian.com)";

/** Nominatim usage policy: absolute max 1 request/second; we do one call per audit. */
export async function geocode(query: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<{ lat: number; lon: number; displayName: string } | null> {
  const f = opts.fetchImpl ?? fetch;
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=1`;
  const res = await f(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const data = (await res.json()) as { lat: string; lon: string; display_name: string }[];
  const hit = data[0];
  return hit ? { lat: Number(hit.lat), lon: Number(hit.lon), displayName: hit.display_name } : null;
}

/** Map a free-text industry to OSM tags. Only well-known categories. */
export function osmTagsFor(industry: string | undefined): string[] {
  const i = (industry ?? "").toLowerCase();
  if (/dent|clinic|medical|physio|doctor|health/.test(i)) return ['amenity=dentist', 'amenity=clinic', 'amenity=doctors', 'amenity=pharmacy'];
  if (/plumb|electric|installer|construction|renovat|roof/.test(i)) return ["craft=plumber", "craft=electrician", "craft=carpenter", "shop=doityourself"];
  if (/restaurant|hospitality|cafe|bistro|food/.test(i)) return ["amenity=restaurant", "amenity=cafe", "amenity=fast_food"];
  if (/shop|retail|store|ecommerce/.test(i)) return ["shop=clothes", "shop=furniture", "shop=electronics"];
  if (/beauty|salon|hair/.test(i)) return ["shop=hairdresser", "shop=beauty"];
  if (/law|account|consult|agency|software|saas/.test(i)) return ["office=lawyer", "office=accountant", "office=company"];
  if (/hotel|b&b|guesthouse/.test(i)) return ["tourism=hotel", "tourism=guest_house"];
  if (/garage|car repair|auto/.test(i)) return ["shop=car_repair"];
  if (/real ?estate|makelaar/.test(i)) return ["office=estate_agent"];
  return ["office=company", "shop=yes"];
}

/**
 * Whether a nearby OSM category plausibly belongs to the same trade.
 *
 * The trade tags above are a coarse net (a plumber query also returns
 * DIY shops), and generic categories - or a missing industry - match
 * everything. Comparing a plumber with a hardware megastore produces
 * nonsense "competitors are ahead" claims, so only businesses sharing the
 * prospect's trade words survive. Unknown on either side stays inclusive.
 */
export function sameTrade(prospectIndustry: string | undefined, placeCategory: string | undefined): boolean {
  if (!prospectIndustry || !placeCategory) return true;
  const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).map((w) => w.slice(0, 4));
  const a = words(prospectIndustry);
  if (!a.length) return true;
  const b = words(placeCategory);
  return a.some((w) => b.includes(w));
}

const OVERPASS_ENDPOINTS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

/** Query nearby businesses of the mapped categories within ~8 km. One request per audit. */
export async function nearbyBusinesses(lat: number, lon: number, industry: string | undefined, opts: { radiusM?: number; limit?: number; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<GeoPlace[]> {
  const f = opts.fetchImpl ?? fetch;
  const radius = Math.min(opts.radiusM ?? 8000, 15000);
  const tags = osmTagsFor(industry);
  const clauses = tags.map((t) => {
    const [k, v] = t.split("=");
    return `nwr[${JSON.stringify(k)}=${JSON.stringify(v)}](around:${radius},${lat},${lon});`;
  });
  const query = `[out:json][timeout:60];(${clauses.join("")});out center ${opts.limit ?? 80};`;
  let lastErr = "";
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await f(endpoint, {
        method: "POST",
        headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
      });
      if (!res.ok) {
        lastErr = `Overpass ${res.status} at ${endpoint}`;
        continue;
      }
      const raw = await res.text();
      if (raw.trimStart().startsWith("<")) {
        lastErr = `Overpass XML error at ${endpoint}`;
        continue;
      }
      const data = JSON.parse(raw) as {
        elements?: {
          type: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }[];
      };
      const out: GeoPlace[] = [];
      for (const el of data.elements ?? []) {
        const tags = el.tags ?? {};
        if (!tags.name) continue;
        const plat = el.center?.lat ?? el.lat;
        const plon = el.center?.lon ?? el.lon;
        const distance = plat !== undefined && plon !== undefined ? haversine(lat, lon, plat, plon) : undefined;
        out.push({
          name: tags.name,
          category: tags.amenity ?? tags.craft ?? tags.shop ?? tags.office ?? tags.tourism ?? tags.healthcare,
          distanceMeters: distance !== undefined ? Math.round(distance) : undefined,
          address: [tags["addr:street"], tags["addr:housenumber"], tags["addr:city"]].filter(Boolean).join(" ") || undefined,
          website: tags.website ?? tags["contact:website"],
          phone: tags.phone ?? tags["contact:phone"],
          hours: tags.opening_hours,
          brand: tags.brand,
          operator: tags.operator,
          social: (
            [
              ["facebook", tags["contact:facebook"]],
              ["instagram", tags["contact:instagram"]],
              ["linkedin", tags["contact:linkedin"]],
              ["tiktok", tags["contact:tiktok"]],
              ["youtube", tags["contact:youtube"]],
            ] as [string, string | undefined][]
          )
            .filter(([, u]) => Boolean(u))
            .map(([platform, url]) => ({ platform, url: url! })),
        });
      }
      return out.sort((a, b) => (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0));
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(`Overpass unavailable: ${lastErr}`);
}

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Derive competitor summaries from nearby OSM businesses (nearest, with a website first). */
export function competitorsFromPlaces(places: GeoPlace[], businessName: string, max = 6, industry?: string): CompetitorSummary[] {
  const own = businessName.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  return places
    .filter((p) => p.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim() !== own)
    // Same trade only: a hardware store is a supplier, not a competitor, and
    // comparing a plumber with it produces false "competitor ahead" claims.
    .filter((p) => sameTrade(industry, p.category))
    .sort((a, b) => (b.website ? 1 : 0) - (a.website ? 1 : 0) || (a.distanceMeters ?? 0) - (b.distanceMeters ?? 0))
    .slice(0, max)
    .map((p) => ({
      name: p.name,
      url: p.website,
      reason: `${p.category ?? "business"}${p.distanceMeters !== undefined ? ` within ${(p.distanceMeters / 1000).toFixed(1)} km` : " nearby"} (OpenStreetMap)`,
      strengths: p.website ? ["a website is listed"] : [],
      gaps: p.website ? [] : ["no website listed"],
      // OSM is community data: the listing is a lead, not a verified identity.
      confidence: "inferred",
      category: p.category,
      distanceKm: p.distanceMeters !== undefined ? Math.round(p.distanceMeters / 100) / 10 : undefined,
      brand: p.brand,
    }));
}

/** Full geo research for one audit. */
export async function researchGeo(businessName: string, location: string | undefined, industry: string | undefined, opts: { fetchImpl?: typeof fetch; coordinates?: { lat: number; lng: number } } = {}): Promise<GeoOutcome> {
  if (!location && !opts.coordinates) return { status: "unavailable", reason: "no location to geocode" };
  try {
    // Known coordinates (e.g. from a Maps link) are used as-is: geocoding a
    // coordinate string would resolve to an arbitrary nearby POI.
    const loc = opts.coordinates
      ? { lat: opts.coordinates.lat, lon: opts.coordinates.lng, displayName: location ?? businessName }
      // Nominatim usage policy: max 1 request/second - space the two attempts.
      : ((await geocode(`${businessName}, ${location}`, opts)) ?? (await sleep(1100).then(() => geocode(location!, opts))));
    if (!loc) return { status: "unavailable", reason: `could not geocode ${location}` };
    const places = await nearbyBusinesses(loc.lat, loc.lon, industry, opts);
    return { status: "done", location: loc, nearby: places.slice(0, 40), competitors: competitorsFromPlaces(places, businessName, 6, industry) };
  } catch (e) {
    return { status: "failed", reason: (e as Error).message };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
