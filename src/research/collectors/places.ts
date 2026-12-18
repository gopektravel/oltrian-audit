/**
 * Google Places adapter (Maps presence, rating, reviews).
 * Requires GOOGLE_PLACES_API_KEY; without it the module reports "unavailable" -
 * the audit says so explicitly and never fabricates map data.
 */

import type { MapsPresence } from "../../domain/types";

export interface PlacesOutcome {
  status: "done" | "unavailable" | "failed";
  maps?: MapsPresence;
  reason?: string;
}

const TEXT_SEARCH = "https://places.googleapis.com/v1/places:searchText";
const FIELDS = [
  "places.displayName",
  "places.formattedAddress",
  "places.rating",
  "places.userRatingCount",
  "places.types",
  "places.primaryTypeDisplayName",
  "places.nationalPhoneNumber",
  "places.websiteUri",
  "places.regularOpeningHours",
  "places.photos",
  "places.instagramUri",
  "places.facebookUri",
  "places.tiktokUri",
  "places.youtubeUri",
  "places.linkedinUri",
].join(",");

/**
 * Pick the result that actually is this business: exact/contained name match
 * first, then address overlap with the given location. Returns null when no
 * candidate is convincing - an unverified match is worse than a miss.
 */
export function selectBestPlace<T extends { displayName?: { text?: string }; formattedAddress?: string; rating?: number; userRatingCount?: number }>(
  places: T[],
  businessName: string,
  location?: string,
): T | null {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\b(bv|nv|vzw|ab|sprl|sa|gmbh|ltd|inc|llc)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const name = norm(businessName);
  const loc = norm(location ?? "");
  const scored = places.map((p, i) => {
    const pn = norm(p.displayName?.text ?? "");
    const pa = norm(p.formattedAddress ?? "");
    let score = 0;
    if (pn && name) {
      if (pn === name) score += 3;
      else if (pn.includes(name) || name.includes(pn)) score += 2;
      else {
        const words = name.split(" ").filter((w) => w.length > 2);
        if (words.length && words.every((w) => pn.includes(w))) score += 1;
      }
    }
    if (loc) {
      const locWords = loc.split(" ").filter((w) => w.length > 2);
      if (locWords.some((w) => pa.includes(w))) score += 1;
    }
    // Tie-break on prominence: rating count, then API order.
    return { p, score, reviews: p.userRatingCount ?? 0, i };
  });
  scored.sort((a, b) => b.score - a.score || b.reviews - a.reviews || a.i - b.i);
  const best = scored[0];
  return best && best.score >= 2 ? best.p : null;
}

export async function lookupMapsPresence(
  query: string,
  opts: { apiKey?: string; fetchImpl?: typeof fetch; businessName?: string; location?: string } = {},
): Promise<PlacesOutcome> {
  const apiKey = opts.apiKey ?? process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) return { status: "unavailable", reason: "GOOGLE_PLACES_API_KEY not configured" };
  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(TEXT_SEARCH, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": FIELDS,
      },
      body: JSON.stringify({ textQuery: query, maxResultCount: 5 }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { status: "failed", reason: `Places API ${res.status}: ${detail.slice(0, 200)}` };
    }
    const data = (await res.json()) as {
      places?: {
        displayName?: { text?: string };
        formattedAddress?: string;
        rating?: number;
        userRatingCount?: number;
        types?: string[];
        primaryTypeDisplayName?: { text?: string };
        nationalPhoneNumber?: string;
        websiteUri?: string;
        regularOpeningHours?: { weekdayDescriptions?: string[] };
        photos?: unknown[];
        instagramUri?: string;
        facebookUri?: string;
        tiktokUri?: string;
        youtubeUri?: string;
        linkedinUri?: string;
      }[];
    };
    const p = selectBestPlace(data.places ?? [], opts.businessName ?? query.split(" ").slice(0, 4).join(" "), opts.location);
    if (!p) return { status: "done", maps: { found: false }, reason: "no confident identity match" };
    return {
      status: "done",
      maps: {
        found: true,
        name: p.displayName?.text,
        rating: p.rating,
        reviewCount: p.userRatingCount,
        categories: [p.primaryTypeDisplayName?.text, ...(p.types ?? [])].filter(Boolean) as string[],
        address: p.formattedAddress,
        phone: p.nationalPhoneNumber,
        website: p.websiteUri,
        hours: p.regularOpeningHours?.weekdayDescriptions?.join("; "),
        hasPhotos: (p.photos?.length ?? 0) > 0,
        social: (
          [
            ["instagram", p.instagramUri],
            ["facebook", p.facebookUri],
            ["tiktok", p.tiktokUri],
            ["youtube", p.youtubeUri],
            ["linkedin", p.linkedinUri],
          ] as [string, string | undefined][]
        )
          .filter(([, u]) => Boolean(u))
          .map(([platform, url]) => ({ platform, url: url! })),
        source: "Google Places",
      },
    };
  } catch (e) {
    return { status: "failed", reason: (e as Error).message };
  }
}
