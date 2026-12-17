# Implementation plan - OLTRIAN AUDIT

Milestones (internal, not approval gates):

1. **Foundation**: repo, docs, design tokens, DB schema + migration runner (PGlite local,
   Postgres/Supabase prod), typed data access, env templates. [ ]
2. **Domain + finance**: business-intelligence types, evidence model, deterministic
   financial engine with unit tests (automation, web conversion, missed enquiries,
   acquisition, unified scenario with no double counting, currencies). [ ]
3. **Research engine**: SSRF-safe fetcher, robots/sitemap, multi-page crawler with
   bounded concurrency, HTML extraction (metadata, JSON-LD, headings, links, images,
   forms, tech detection, contact info), performance probes, screenshot capture
   (Playwright, optional), Google Places adapter (optional key), competitor discovery
   heuristics, evidence store. [ ]
4. **AI layer**: provider abstraction (OpenCode CLI now), prompts per specialist,
   Zod-validated structured outputs, retry/repair/fallback, cost accounting. [ ]
5. **Coordinator**: durable job queue (claim with SKIP LOCKED / transactional claim),
   stage checkpointing, resume, bounded retries, cancellation, resource limits. [ ]
6. **Specialists + synthesis + review**: Ollie/Web/Spark/Scout/Echo assessments,
   cross-specialist synthesis, adversarial reviewer with severity gating. [ ]
7. **Discovery questionnaire**: generated questions from gaps, answer editing,
   recalculation. [ ]
8. **UI**: internal workspace (audit creation, progress, evidence, editing, questions,
   finances, report preview, sharing), presentation mode, shared report. [ ]
9. **Verification**: unit/integration/e2e tests, seeded demo audit end-to-end,
   security review, docs, deployment files. [ ]

Working state is tracked in `docs/status.md`.
