# Research APIs and integrations

Status as of 2026-12-17. Free-first: everything below runs at €0 today.

## Working now (no key, no registration)

| Integration | Source | Used for |
|---|---|---|
| Website crawl + render | own crawler (safe-fetch + Playwright Chromium) | pages, metadata, forms, links, images, tech, analytics |
| Lighthouse | local Chromium (`scripts/lighthouse-run.mjs`) | performance, accessibility, SEO, best practices, CWV lab metrics |
| OpenStreetMap Nominatim | public API (fair-use, 1 req/s) | geocoding a business location |
| OpenStreetMap Overpass | public mirrors | nearby businesses, competitor discovery |
| RDAP | rdap.org bootstrap | domain registration data (domain intelligence in the website stage) |
| DNS | Node resolver + Google Public DNS (DoH) | records, SPF/DMARC/DKIM hints (domain intelligence in the website stage) |
| ECB reference rates | ecb.europa.eu XML | explicit currency conversion only (module ready; not yet called by the pipeline) |
| Technology detection | own MIT fingerprint set | CMS, framework, analytics, payments, booking… |
| AI search visibility | robots.txt AI-crawler rules + llms.txt | GPTBot/ClaudeBot/PerplexityBot etc. |
| AI backend | OpenCode CLI with free models | specialist analysis, synthesis, review |

## Implemented, activates when a key exists

| Integration | Env var | Free allowance | What it adds |
|---|---|---|---|
| Google Places | `GOOGLE_PLACES_API_KEY` | Monthly free allowance per SKU; **billing must be enabled on the Google Cloud project** | Maps presence, rating, review count, address, hours |

## Planned, not implemented

| Integration | Env var | What it would add |
|---|---|---|
| Google PageSpeed Insights | none needed | Cross-check of Lighthouse (we already run Lighthouse locally) - no code exists yet |
| Search visibility (e.g. Brave Search) | `SEARCH_API_KEY`, `SEARCH_API_URL` | Search-result presence for the business name - no adapter exists yet |

## Not provisionable autonomously (needs the owner)

Creating a Google Cloud API key requires accepting the Google Cloud ToS and enabling
billing for Places - both are owner actions, and doing it with the operator's Google
account without consent is out of scope. Everything else in the list below either needs
no registration or an account only the owner can create.

### Consolidated owner list (nothing else is waiting on Jesse)

1. `GOOGLE_PLACES_API_KEY` - Google Cloud project with Places API enabled (billing enabled;
   you already have free monthly allowances). Paste into AUDIT's `.env` / Vercel env.
2. `SEARCH_API_KEY` (+ `SEARCH_API_URL`) - optional, any search API with a free tier
   (Brave Search, or a self-hosted SearXNG instance).
3. Nothing else: GitHub, Vercel and Supabase credentials already existed in the vault and
   were used directly.

## Deliberately not used

- **Webappanalyzer technology data** - GPL-3.0; embedding it would force this MIT app to
  GPL. We use our own fingerprints (MIT) instead.
- **gomaps scraper / Google Maps scraping** - violates Google's Maps Platform terms; we
  use the official Places API when authorized.
- **SearXNG hosted scraping** - would be a self-hosted service; the search adapter accepts
  any endpoint if one is later deployed.
- **Common Crawl / World Bank / Wikidata** - investigated; they add little to a
  per-business audit beyond what the website, OSM and RDAP already provide, and each adds
  a large data dependency. Revisit if a concrete need appears.

## Quota safety

- All providers are optional and degrade gracefully (the stage is marked `skipped` with a reason).
- Requests are bounded (timeouts, size caps, page budgets) and cached per audit via the
  evidence store (identical observations are deduplicated by content hash).
- Google Places is called once per audit; OSM once per audit; Lighthouse once per audit.
