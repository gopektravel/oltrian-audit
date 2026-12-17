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
].join(",");

export async function lookupMapsPresence(query: string, opts: { apiKey?: string; fetchImpl?: typeof fetch } = {}): Promise<PlacesOutcome> {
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
      body: JSON.stringify({ textQuery: query, maxResultCount: 1 }),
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
      }[];
    };
    const p = data.places?.[0];
    if (!p) return { status: "done", maps: { found: false } };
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
        source: "Google Places",
      },
    };
  } catch (e) {
    return { status: "failed", reason: (e as Error).message };
  }
}
