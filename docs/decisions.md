# Technical decisions

Each entry: decision, alternatives, reason, cost if wrong.

## D-001 Web framework: Next.js 16.5.3 (App Router) + React 19 + TypeScript

- Alternatives: Vite + React SPA with a separate API; SvelteKit; plain Express + templates.
- Reason: matches existing OLTRIAN frontend architecture, server components keep internal
  data server-side by default, route handlers give us API endpoints for the coordinator,
  and it deploys to Vercel or `next start` on the VPS unchanged.
- Cost if wrong: framework-level rewrite of UI only; domain/finance/research code is
  framework-independent TypeScript.

## D-002 Styling: Tailwind CSS v4 (CSS-first `@theme`) with OLTRIAN tokens

- Alternatives: vanilla CSS modules, styled-components, Panda CSS.
- Reason: v4 has zero config file, tokens live in one `globals.css`, and OLTRIAN already uses
  Tailwind v3.4 in marketing app. Tokens: forest #153D2E, lime #C8F36A, ivory #F7F6EF,
  leaf #4EAD79, charcoal #222622, muted #5F6A61.
- Cost if wrong: class-level restyle, no data impact.

## D-003 Database: Postgres everywhere - Supabase (production) / PGlite embedded (local, tests)

- Alternatives: SQLite-only local, Mongo, file-based store.
- Reason: Supabase is mandated as central DB for OLTRIAN; PGlite is real Postgres compiled to
  WASM so the same SQL/migrations run locally with zero services, keeping the repo portable
  and tests hermetic. One SQL dialect, no drift.
- Data access through a narrow typed repository layer (`src/lib/db`) so the driver
  (PGlite vs postgres-js) is swappable by env.
- Cost if wrong: repository layer isolates the blast radius.

## D-004 Job queue: Postgres table with transactional claim (`FOR UPDATE SKIP LOCKED`)

- Alternatives: Redis/BullMQ, pg-boss, Temporal, in-memory.
- Reason: no new service on the VPS, durable by default, idempotent claiming, easy to
  inspect in the workspace UI. PGlite does not need SKIP LOCKED locally (single process).
- Cost if wrong: queue logic is one module; swapping to pg-boss later is contained.

## D-005 Research crawling: own bounded crawler on Playwright (rendered pages) + cheerio (HTML)

- Alternatives: Crawl4AI (Python, extra runtime), Firecrawl (paid API), Crawlee (heavy),
  Puppeteer.
- Reason: Playwright browsers are already installed on this VPS; we need screenshots and
  rendered DOM anyway; own crawler gives explicit bounds, SSRF protection and
  robots.txt politeness control. Cheerio for cheap static parsing.
- Cost if wrong: crawler is a replaceable module (`src/research/collectors/crawler.ts`).

## D-006 AI provider: OpenCode CLI (`opencode run --standalone --format json`) behind an adapter

- Alternatives: direct provider APIs (need keys), local Ollama (no models installed),
  SDK/HTTP to the running server (auth-gated; CLI is documented and stable).
- Reason: verified working on this VPS with free models and JSONL output carrying
  sessionID/cost/tokens; `--standalone` isolates each audit in its own private server so
  production research never shares the operator's development session. Adapter interface
  (`AiProvider`) allows OpenAI-compatible HTTP providers later via env config.
- Cost if wrong: one adapter class replaced.

## D-007 Charts: Apache ECharts 6 (tree-shaken, direct `echarts.init` in a client hook)

- Alternatives: Recharts, visx.
- Reason: waterfall, radar, gauge, stacked area all native; smooth tween on scenario slider
  updates; decal/aria accessibility support.
- Cost if wrong: chart components are leaf components.

## D-008 UI primitives: hand-rolled accessible components + Radix-style patterns in-house

- Alternatives: shadcn/ui (Base UI or Radix), full Radix dependency.
- Reason: keep dependency surface minimal and the visual identity bespoke (premium report,
  not generic dashboard); only primitives we actually need (accordion, tabs, dialog,
  tooltip, slider) are built with native `<details>`/ARIA patterns where possible.
- Cost if wrong: primitives are small, replaceable files.

## D-009 Motion: Motion (framer-motion successor) for restrained reveals only

- Reason: `MotionConfig reducedMotion="user"` built in; used for opacity/translate reveals
  and KPI count-ups only. Report stays printable/readable with JS disabled where possible.
- Cost if wrong: remove the motion wrapper, content unaffected.

## D-010 Auth: operator login via Supabase Auth (email) in production; local dev via env-provided
operator credential; shared reports via opaque high-entropy tokens stored hashed.

- Reason: single operator, no customer accounts. Shared report tokens are random 32-byte
  base64url, stored as SHA-256 hash, revocable and expirable. No PII in tokens.
- Cost if wrong: auth is one middleware + one table.

## Phase 0 correctness fixes (2026-12-18)

Confirmed defects from the source review, all fixed with regression tests:

- **Unknown margin (effectiveMargin returned 1)**: profit is now unknown (0) and revenue stays separate;
  gross revenue can never be presented as profit.
- **Places identity**: `selectBestPlace` verifies name/address across up to 5 results instead of taking
  the first; no convincing match means "not found", never a merged unrelated business.
- **Website stored as maps_url**: the pipeline now fills `website_url` from Places when missing.
- **Ordering**: Places research runs before the website crawl so a discovered website is used.
- **Crawl budget**: default 16 pages (was 8), still bounded by `RESEARCH_MAX_PAGES`.
- **Autonomous answers**: the preliminary audit completes without answers; open essential questions
  become report uncertainties. `AWAIT_ANSWERS=strict` restores the old pause.
- **Report attribution**: opportunity financials match by exact id, then specialist+title; no prefix matching.
- **Simulator**: recomputes per-opportunity values at the chosen adoption instead of scaling one total.
- **Single-link input**: a Google Maps link alone is enough - it resolves to business name + coordinates
  (`src/research/collectors/maps-link.ts`, safeFetch-bounded). Business name is optional with a Maps link.
- **Dead capacity code** removed from buildScenario.

Known gap (documented, not corrupted): answers change financial inputs, but the shared report only
reflects them after the next pipeline run; the audit page offers Re-run analysis for that.

## Phase 1 open-source selection (2026-12-18)

Surveyed (read-only research subagent) with repo facts verified locally:

- **Adopted - axe-core via @axe-core/playwright** (4.14.1, MPL-2.0): rule-level WCAG findings
  on the rendered homepage become evidence; Lighthouse only gives a score.
- **Adopted - own JSON-LD validator** (`src/research/extract/structured-data.ts`): pure functions,
  no dependency; validates LocalBusiness identity, NAP consistency and AggregateRating spam.
- **Adopted - Playwright tracing** (already installed): `context.tracing` captures snapshots and
  network for debugging audit runs; enabled only when an artifacts directory is available.
- **Investigate - SearXNG** (AGPL-3.0, self-hosted service): the zero-credential search path the
  docs already anticipate; not deployed yet, so no action until a search backend matters.
- **Rejected - Crawl4AI, Crawlee, Trafilatura**: the project already owns a bounded,
  SSRF-guarded, robots-honouring Playwright+cheerio crawler (D-005); these add runtimes or
  duplicate it.
- **Investigate - @mozilla/readability**: only if AI extraction quality proves insufficient.
- **Deferred - screenshot annotation**: no drop-in Node library; Playwright bounding boxes plus a
  thin SVG overlay is the pragmatic path when the report needs annotated evidence.
