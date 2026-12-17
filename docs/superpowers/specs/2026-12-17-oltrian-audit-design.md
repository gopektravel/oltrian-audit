# OLTRIAN AUDIT - Design

Status: **approved by mission brief** (owner delegated design decisions; autonomous build mandate, 2026-12-17)

## Intent and why

OLTRIAN AUDIT is an autonomous AI business consultant: it researches a business's
full public footprint, measures its website deterministically, reasons about five
specialist areas (Ollie, Web, Spark, Scout, Echo), asks the questions only the owner
can answer, computes a defensible financial case, and renders one comprehensive,
interactive strategy report. It is a private sales/consulting tool for the OLTRIAN
operator, shared manually with prospects via revocable links.

## Goals

- Evidence-first: every claim carries provenance (verified / stated / inferred / estimate / unknown).
- Deterministic measurements and financial math; AI only for interpretation and synthesis.
- One audit, three views: internal workspace, presentation mode, shared customer report.
- Durable job queue with checkpointing, resume, bounded retries.
- Independent, adversarial quality review before a report can be shared.
- Portable: runs on the VPS and on any machine with Docker or Node + Postgres.

## Non-goals

- Public audit requests, customer accounts, paid tiers, white-label, PDF export,
  proposals/contracts, automatic emails, public advertising.
- Intrusive security testing, bypassing auth/paywalls/CAPTCHAs, external side effects.

## Approaches considered

1. **Next.js monolith + coordinator inside the web app.** Simple, but long-running
   research would live in request handlers; fragile across restarts.
2. **Next.js UI + Supabase/Postgres + separate long-running coordinator process
   (chosen).** The web app reads/writes the database; a standalone Node coordinator
   claims queued jobs transactionally, checkpoints each stage, and drives isolated
   OpenCode sessions and research tools. Survives UI restarts, deployable separately.
3. **Workflow engine (Temporal/Windmill) as coordinator.** Powerful but heavy for one
   operator; adds infra and learning cost without changing the product.

Approach 2 chosen: separation of concerns, resumability, and independent deployment
(web on Vercel possible, coordinator on the VPS) with minimal infrastructure.

## Design (summary)

- **Data**: Postgres (Supabase in OLTRIAN, embedded PGlite for local/dev). One
  `audit_*` schema namespace, RLS on everything, owner-only writes for internal data,
  token-gated read-only view for shared reports.
- **Research engine**: modular collectors (website crawl via Playwright + cheerio,
  technical measurements, maps/local presence via Google Places when a key is
  configured, search visibility heuristics, social discovery, competitors), all
  writing evidence rows into one central business-intelligence record.
- **AI layer**: provider adapter (`OpenCodeCliProvider` now, `OpenAiCompatProvider`
  later). Specialist analysts consume the shared BI record; every structured output is
  Zod-validated; malformed output is retried then degraded with explicit status.
- **Financial engine**: pure TypeScript, fully unit-tested. Per-specialist
  calculators feed one scenario model that prevents double counting (capacity
  constraints, shared funnels, margin-based profit).
- **Synthesis + review**: cross-specialist strategy synthesis, then an adversarial
  reviewer that must produce concrete objections; unresolved high-severity
  objections block sharing.
- **UI**: OLTRIAN identity (forest/lime/ivory), editorial typography, restrained
  motion. Internal workspace at `/audits`, presentation at `/present/[id]`, shared
  report at `/r/[token]`.

## What is left to the builder (me)

Everything else: exact schema, module boundaries, UI composition, scheduling,
concurrency limits, test matrix.
