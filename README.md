# OLTRIAN AUDIT

AI business consultant: researches a business's public footprint, measures its website,
runs five specialist assessments (Ollie, Web, Spark, Scout, Echo), asks the questions only
the owner can answer, computes a financial case and renders one comprehensive interactive
strategy report.

- Private operator workspace, presentation mode, and token-gated shared report.
- Evidence-first: every claim is labelled verified / stated / inferred / estimate / unknown.
- Deterministic measurements and financial math; AI for interpretation and synthesis.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Postgres (Supabase in
production, embedded PGlite locally) · Playwright research · ECharts · OpenCode as the AI
backend behind a provider adapter.

## Development

    npm install
    npm run db:migrate     # local PGlite at .data/pglite
    npm run dev           # http://localhost:3300
    npm test              # vitest
    npm run typecheck

The coordinator (durable job worker) runs separately:

    npm run coordinator

## Configuration

Copy `env.example` to `.env` and fill in what you need. Nothing is required for local
development; external research sources (Google Places, search APIs) degrade gracefully
when their keys are absent and say so in the report.

## Documentation

- `docs/status.md` - persistent project state
- `docs/decisions.md` - technical decisions
- `docs/architecture.md` - how the system fits together
- `docs/plans/` - implementation plan
- `docs/superpowers/specs/` - product design

## License

MIT. OLTRIAN branding and commercial configuration are not part of the open-source core.
