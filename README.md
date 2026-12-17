# OLTRIAN AUDIT

**An autonomous AI business consultant.** Give it a business - a website, a Google Maps listing, or just a name and a city - and it researches the business's public footprint, measures its website, runs five specialist assessments, asks the questions only the owner can answer, computes a defensible financial case, and renders one comprehensive interactive strategy report.

Free and open source (MIT). Deploy it for your own consulting, agency, or as a learning project.

```
Website / Maps / Name  ->  research  ->  five specialists  ->  synthesis  ->  review
                      ->  your answers  ->  financial model  ->  interactive report
```

## What it does

- **Researches** the business's website (bounded, robots-aware crawl with JS rendering and screenshots), local presence, competitors, domain/DNS/email-auth, technology stack and AI-search visibility.
- **Measures** performance with local Lighthouse on Chromium (performance, accessibility, SEO, best practices, Core Web Vitals lab metrics) and maps the local market through OpenStreetMap.
- **Assesses** five specialist areas - **Ollie** (automation), **Web** (websites), **Spark** (marketing), **Scout** (lead generation), **Echo** (customer communication) - each grounded in shared evidence.
- **Synthesizes** the five into one strategy, with dependencies, trade-offs and a recommended subset (it does *not* push all five by default).
- **Reviews itself** with an adversarial reviewer that must produce concrete objections; blocking ones prevent sharing.
- **Asks** you the discovery questions research cannot answer, then **models** the financial impact deterministically (conservative / base / optimistic, capacity-capped, no double counting).
- **Presents** the result as three views of one audit: an internal workspace, a live presentation mode, and a token-gated customer report.

Every claim is labelled **verified / stated / inferred / estimate / unknown**. Numbers are computed by code; AI is used only for interpretation and strategy.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Postgres (Supabase or any Postgres; embedded PGlite for local dev) · Playwright research · Lighthouse · ECharts · an OpenCode CLI or any OpenAI-compatible model as the AI backend.

## Quick start (local)

```bash
npm install
cp env.example .env          # set AUDIT_OPERATOR_TOKEN and (optionally) AI settings
npm run db:migrate          # embedded Postgres (PGlite) at .data/pglite
npm run dev                # http://localhost:3300
```

In development the coordinator (the durable job worker) can run inside the dev
server: set `AUDIT_DEV_COORDINATOR=true` in `.env`. For production, run it separately
with `npm run coordinator`.

You also need Playwright's Chromium for rendered research:

```bash
npx playwright install chromium
```

## Docker Compose

```bash
cp env.example .env      # set POSTGRES_PASSWORD, AUDIT_OPERATOR_TOKEN, AI settings
docker compose build
docker compose run --rm migrate
docker compose up -d web coordinator
# web: http://localhost:3300
```

Seed a synthetic demo audit (no AI calls needed):

```bash
docker compose run --rm -e AUDIT_DB=postgres -e DATABASE_URL=... web npm run db:seed
```

## Configuration

Everything is optional except `AUDIT_OPERATOR_TOKEN` (or Supabase auth). See
`env.example` for the full list: AI provider/model/fallbacks, Google Places,
search API, rendering and crawl budgets, coordinator concurrency.

- **AI providers**: `AI_PROVIDER=opencode` (default, uses the `opencode` CLI) or
  `AI_PROVIDER=openai-compatible` with `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`.
  Anything that speaks the OpenAI chat-completions API works (Ollama, vLLM, Lemonade,
  hosted providers).
- **Research integrations**: all external providers are optional and replaceable;
  missing keys mark that module unavailable with a reason instead of failing the audit.

## Branding

Branding lives in one place: `src/config/brand.ts` (name, tagline, colors) plus the
Tailwind theme tokens in `src/app/globals.css`. Change those to rebrand your instance;
the OLTRIAN name and the five specialist names are ordinary strings in the same config.

## Demo data

`npm run db:seed` creates "Northwind Dental Studio", a synthetic dental clinic with a
complete audit (business intelligence, five assessments, findings, questions and
financial inputs) - clearly marked synthetic.

## Architecture

See [docs/architecture.md](docs/architecture.md). The short version: a Next.js UI, a
Postgres data layer, a standalone coordinator that claims durable jobs and runs
checkpointed pipeline stages, a modular research engine, and an AI layer behind a
provider interface. Interrupted audits resume where they stopped.

## Testing

```bash
npm test          # unit + integration (hermetic where needed)
npm run typecheck
npm run build
```

The integration test runs the whole pipeline against a real website with a scripted AI
provider (no API cost).

## Documentation

- [docs/architecture.md](docs/architecture.md) - how the system fits together
- [docs/deployment.md](docs/deployment.md) - production deployment, backups
- [docs/decisions.md](docs/decisions.md) - technical decisions and why
- [docs/api-integrations.md](docs/api-integrations.md) - research APIs and what each adds
- [docs/dependencies-and-licenses.md](docs/dependencies-and-licenses.md) - dependency inventory

## License

MIT - see [LICENSE](LICENSE). Use it, modify it, deploy it, sell with it.

OLTRIAN's own hosted instance, customer data and commercial configuration are not part
of this repository.
