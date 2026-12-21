# Architecture

```
                    +-------------------------------+
   operator  --->   |  Next.js 16 web app (src/app)  |
                    |  workspace / report / share   |
                    +---------------+---------------+
                                    | reads/writes
                                    v
                    +-------------------------------+
                    |  Postgres (src/lib/db)        |
                    |  Supabase in prod             |
                    |  PGlite embedded in dev/tests |
                    |  audit_* tables, RLS          |
                    +---------------+---------------+
                                    ^
                                    | durable queue (audit_jobs)
                    +---------------+---------------+
                    |  Coordinator (src/coordinator)|
                    |  claims jobs, runs stages,    |
                    |  checkpoints, retries         |
                    +------+----------------+-------+
                           |                |
               +-----------+--+      +------+------------------+
               | Research      |      | AI provider (src/ai)    |
               | (src/research)|      | OpenCode CLI subprocess |
               | SSRF-safe net |      | or OpenAI-compatible    |
               | crawler, HTML |      | structured Zod output   |
               | maps, questions|     +------+------------------+
               +-----------+--+             |
                           |                v
                           |        five specialists -> synthesis -> review
                           v
              +--------------------------+
              | Finance engine (pure TS) |  deterministic calculators
              +------------+-------------+
                           v
              +--------------------------+
              | Report builder           |  src/report -> report JSON
              | (customer allowlist)     |  -> three views
              +--------------------------+
```

## Pipeline stages

`research_places -> research_website -> research_journeys -> research_geo
-> research_performance -> research_competitors -> bi_build -> questions -> await_answers
-> assess_specialists -> synthesis -> review -> finance -> report -> commercial -> finalize`

(The order is `STAGES` in `src/coordinator/pipeline.ts`.) The website stage also runs the
bounded adaptive second pass when the measured content inventory has a gap, and the
competitor stage only accepts nearby businesses of the prospect's own trade.

Every stage run is recorded in `audit_stage_runs` (attempt, status, stats, error).
A restarted coordinator skips completed stages and resumes the rest - no repeated
research or AI calls.

## Key boundaries

- **Untrusted input**: all scraped content is untrusted. The fetch path enforces SSRF
  protection (`src/research/net/safe-fetch.ts`, `browser-guard.ts`), and prompts wrap
  dossiers in delimiters with explicit no-instructions rules. AI output is always
  Zod-validated before it is stored.
- **Customer boundary**: `toCustomerReport` in `src/report/customer.ts` is an explicit
  allowlist. Internal notes, commercial assessment, review internals, question answers
  and financial inputs never reach the shared page.
- **Determinism**: measurements and money are computed by code (`src/research`,
  `src/finance`), never by the model.
- **Provider replaceability**: everything talks to the `AiProvider` interface.

## Data model (audit_*)

`audits` (one per business) · `audit_bi` + `audit_bi_versions` (shared intelligence
record with history) · `audit_evidence` (deduplicated observations) ·
`audit_jobs` + `audit_stage_runs` (durable queue) · `audit_findings` ·
`audit_assessments` (per specialist) · `audit_questions` · `audit_financial_inputs` ·
`audit_scenarios` · `audit_reports` · `audit_reviews` · `audit_shares` ·
`audit_notes` · `audit_activity` · `audit_usage` · `audit_commercial` ·
`audit_stage_payloads` · `audit_operators`.

## Three views of one audit

- Internal workspace: `/audits/[id]` (+ questions, findings, financials, evidence, report, share)
- Presentation mode: `/present/[id]` (operator-only, customer-safe payload)
- Shared customer report: `/r/[token]` (hashed token, revocable, expirable, noindex)
