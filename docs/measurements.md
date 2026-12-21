# Measured operating costs and resources

All figures observed on the OLTRIAN VPS (6 vCPU, 15 GB RAM) on 2026-12-17.
No API is paid: the AI backend runs open-source free models through OpenCode.

## Per full audit (~14 pipeline stages)

| Stage | Measure |
|---|---|
| Website crawl + render (8 pages) | ~7 s; Chromium tree ≈ 300-700 MB RSS peak |
| Lighthouse (1 page, mobile) | 150-155 s; Chrome tree ≈ 700 MB RSS peak |
| OpenStreetMap geo (Nominatim + Overpass) | 1-90 s depending on upstream; < 10 MB |
| Places (no key) | skipped (0 ms) |
| Five specialist AI calls | ~2-5 min each; opencode subprocess ≈ 85 MB RSS |
| Synthesis AI | ~3-6 min |
| Review AI | ~3-6 min |
| Finance + report + commercial | < 1 s (deterministic code) |
| **Total wall time** | **~20-30 min per audit** on the free model |

Concurrency is 1 by default (`COORDINATOR_MAX_CONCURRENCY=1`), so the VPS load
stays bounded no matter how many audits are queued.

## API cost

| Provider | Cost |
|---|---|
| OpenCode AI backend (free chain) | €0 |
| Lighthouse (local) | €0 |
| OpenStreetMap, RDAP, ECB, DNS | €0 (fair use) |
| Google Places / search | not configured → €0 |

**Total additional API spend: €0.**

## Supabase

The audit tables live in the OLTRIAN Supabase project (paid plan already in
place for other apps). AUDIT adds ~22 tables and negligible storage per audit
(JSONB documents, no binary artefacts in the database).

## Report quality baseline (2026-12-18)

`npx tsx scripts/evaluate-reports.ts` scores every stored report on a fixed rubric
(evidence breadth/depth, honesty, specificity, section completeness, presentation).

Baseline (12 reports, re-measured 2026-12-18 after the research/presentation work): **average 0.80**. Newest full audit (Oltrian, all research
sources active): 0.96 with no missing sections. Weakest areas: older reports lack the
market/social/AI-visibility sections and carry thin evidence (2-3 collectors), so
research coverage - not recommendation quality - is the current bottleneck
(specificity is 1.0 with 0 generic recommendations across all reports).

Re-measured 2026-12-20 (5 stored reports, after the report-quality and research fixes): **average 0.93**.
The three real Australian audits scored 0.96 (Plumb Well Solutions, plumbing), 0.96
(Nundah Family Dentists, dental) and 0.86 (CUSTOM Electrics, electrical); the lowest one
has no OSM-derived market section because Overpass had no nearby businesses for it.
Every report still scores specificity 1.0 (0 generic recommendations).

Re-measured 2026-12-21 (2 audits run with the per-page evidence, consistency, review-signal
and competitor fixes, isolated store): **Nundah Family Dentists 24 evidence rows across 11
collectors (2 cross-page contradictions: phone number, 24/7 vs listed hours)** and
**Bob Pearson Electrical 9 rows across 8 collectors (0 contradictions - a consistent site)**.
Baselines for the same kind of businesses were 7-9 rows, so the research work roughly
tripled the evidence on the richer site. The remaining bottleneck is the free-model research
budget and the missing Places/search keys, which leave the Google listing, Maps data and
search rank unverified (reports label them unknown).
