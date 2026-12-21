/**
 * The audit pipeline: ordered stages, each checkpointed in the database.
 *
 * Stages are idempotent and resumable: if the coordinator restarts, completed
 * stages are skipped and the current one restarts from its checkpoint.
 */

import type { AiProvider } from "../ai/provider";
import { runReview, runSpecialist, runSynthesis, reviewAllowsSharing, ALL_SPECIALISTS } from "../ai/analysts";
import type { BusinessIntelligence, FinancialInputs, ScenarioAssumptions, SpecialistAssessment } from "../domain/types";
import { buildScenario, computeAllOpportunities } from "../finance/engine";
import type { AuditRepository, AuditRecord, JobRecord } from "../lib/db/repository";
import { crawlWebsite } from "../research/collectors/crawler";
import { buildBusinessIntelligence } from "../research/bi";
import { lookupMapsPresence } from "../research/collectors/places";
import { researchGeo } from "../research/collectors/osm";
import { runLighthouse } from "../research/collectors/lighthouse";
import { answersToFinancialInputs, generateQuestions } from "../research/questions";
import { makeEvidence } from "../research/evidence";
import { pageEvidence, researchSatisfied, nextResearchGap } from "../research/evidence-pages";
import { contentInventory, inventoryClaim } from "../research/content-inventory";
import { contradictionEvidence } from "../research/consistency";
import { reviewClaim, reviewSignalsFromPages } from "../research/reviews";
import { defaultJourneys, runCustomerJourneys } from "../research/journeys";
import { researchCompetitors } from "../research/collectors/competitors";
import { domainIntel } from "../research/collectors/domain";
import { analyzeMessaging, messagingEvidenceFrom } from "../research/messaging";
import { researchSocial, socialSourcesFrom } from "../research/social";
import { checkNapConsistency } from "../research/nap";
import { runMessagingAnalysis } from "../ai/messaging";
import { validateStructuredData } from "../research/extract/structured-data";
import { buildReport } from "../report/document";

export const STAGES = [
  "research_places",
  "research_website",
  "research_journeys",
  "research_geo",
  "research_performance",
  "research_competitors",
  "bi_build",
  "questions",
  "await_answers",
  "assess_specialists",
  "synthesis",
  "review",
  "finance",
  "report",
  "commercial",
  "finalize",
] as const;

export type Stage = (typeof STAGES)[number];

export interface PipelineContext {
  repo: AuditRepository;
  ai: AiProvider;
  audit: AuditRecord;
  job: JobRecord;
  log: (msg: string) => void;
  artifactsDir: string;
}

export interface StageOutcome {
  status: "done" | "skipped";
  stats?: Record<string, unknown>;
}

/** Human-readable progress labels for the UI. */
export const STAGE_LABELS: Record<Stage, string> = {
  research_website: "Researching the website",
  research_journeys: "Testing customer journeys",
  research_places: "Checking local presence",
  research_geo: "Mapping the local market",
  research_performance: "Measuring performance (Lighthouse)",
  research_competitors: "Surveying competitors",
  bi_build: "Building the business profile",
  questions: "Preparing discovery questions",
  await_answers: "Waiting for your answers",
  assess_specialists: "Five specialist assessments",
  synthesis: "Combining into one strategy",
  review: "Independent quality review",
  finance: "Financial modelling",
  report: "Rendering the report",
  commercial: "Internal commercial assessment",
  finalize: "Finishing up",
};

// ---------------------------------------------------------------- individual stages

async function stageResearchWebsite(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  // Re-read: identity resolution in the Places stage may have discovered the website.
  const fresh = (await repo.getAudit(audit.id)) ?? audit;
  const websiteUrl = fresh.website_url ?? audit.website_url;
  if (!websiteUrl) return { status: "skipped", stats: { reason: "no website" } };
  const crawl = await crawlWebsite(websiteUrl, {
    maxPages: Number(process.env.RESEARCH_MAX_PAGES ?? 16),
    concurrency: Number(process.env.RESEARCH_CONCURRENCY ?? 3),
    timeoutMs: Number(process.env.RESEARCH_PAGE_TIMEOUT_MS ?? 25_000),
    maxBytes: Number(process.env.RESEARCH_MAX_BYTES ?? 3_000_000),
    render: process.env.RESEARCH_RENDER !== "false",
    log: ctx.log,
    // Each notable page is its own citable observation: evidence grows with
    // what was actually measured, not with one aggregate row.
    onPage: async (page) => {
      const ev = pageEvidence(page);
      if (ev) await repo.addEvidence(audit.id, [ev]);
    },
  });
  const biRow = await repo.getBi(audit.id);
  const bi: BusinessIntelligence = biRow?.document ?? {
    identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] },
  };
  const built = buildBusinessIntelligence(crawl, audit.business_name);
  const merged: BusinessIntelligence = {
    ...bi,
    identity: { ...built.identity, ...bi.identity, name: bi.identity.name },
    website: built.website,
    // research_places already merged and HTTP-checked social presence from
    // three sources. The crawl list is unverified (a link merely exists), so
    // only add platforms nothing has recorded yet instead of overwriting.
    social: [
      ...(bi.social ?? []),
      ...(built.social ?? []).filter((s) => !(bi.social ?? []).some((existing) => existing.platform === s.platform)),
    ],
    coverage: {
      modules: { ...(bi.coverage?.modules ?? {}), website: crawl.reachable ? "done" : "failed" },
      score: crawl.reachable ? 0.35 : 0.1,
    },
  };
  await repo.saveBi(audit.id, merged, "research_website", merged.coverage?.score ?? 0);
  const home = crawl.pages[0]?.extracted;
  const a11y = crawl.pages[0]?.a11y ?? [];
  const sd = validateStructuredData(home?.jsonLd.raw ?? [], {
    title: home?.title,
    text: home?.textContent,
    phones: home ? [...home.links.tel, ...home.contactPoints.filter((c) => c.kind === "phone").map((c) => c.value)] : [],
  });
  // Keep the measured values for later stages: the competitor comparison must
  // judge the prospect with the same extraction as the competitors (no second crawl).
  const a11yNodes = a11y.reduce((n, v) => n + v.nodes, 0);
  // Content inventory of the first pass; an adaptive second pass fills gaps.
  let inventory = contentInventory(crawl.pages);
  let adaptive: { reason: string; pages: number; added: string[] } | undefined;
  // Adaptive research: spend a bounded second pass only because of what the
  // first one found - and only while the audit has time left.
  const startedAt = Date.now();
  const budgetMs = Number(process.env.RESEARCH_TIME_BUDGET_MS ?? 8 * 60_000);
  if (!researchSatisfied(crawl, inventory) && Date.now() - startedAt < budgetMs / 2) {
    const gap = nextResearchGap(inventory);
    const extra = crawl.pages
      .flatMap((p) => p.extracted?.links.internal ?? [])
      .filter((u) => !crawl.pages.some((p) => p.url === u))
      .slice(0, 6);
    if (extra.length) {
      ctx.log(`adaptive second pass: gap "${gap ?? "none"}", trying ${extra.length} unvisited link(s)`);
      const second = await crawlWebsite(extra[0]!, {
        maxPages: Math.max(0, Math.min(4, Number(process.env.RESEARCH_ADAPTIVE_PAGES ?? 4))),
        concurrency: 1,
        timeoutMs: Number(process.env.RESEARCH_PAGE_TIMEOUT_MS ?? 25_000),
        render: false,
        log: ctx.log,
        onPage: async (page) => {
          const ev = pageEvidence(page);
          if (ev) await repo.addEvidence(audit.id, [ev]);
        },
      }).catch(() => null);
      if (second?.pages.length) {
        const known = new Set(crawl.pages.map((p) => p.url));
        const fresh = second.pages.filter((p) => !known.has(p.url));
        inventory = contentInventory([...crawl.pages, ...fresh]);
        adaptive = { reason: `gap: ${gap ?? "unknown"}`, pages: fresh.length, added: fresh.map((p) => p.url) };
      }
    }
  }
  merged.contentInventory = inventory;
  await repo.saveStagePayload(audit.id, "content-inventory", inventory as unknown as Record<string, unknown>);
  if (adaptive) await repo.saveStagePayload(audit.id, "adaptive-research", adaptive as unknown as Record<string, unknown>);
  await repo.saveBi(audit.id, merged, "research_website", merged.coverage?.score ?? 0);
  await repo.saveStagePayload(audit.id, "prospect-measures", {
    a11yViolations: a11yNodes,
    hasBooking: home?.forms.hasBooking,
    hasContactForm: home?.forms.hasContactForm,
    hasLocalBusinessData: sd.hasLocalBusiness,
  });
  // Free DNS/RDAP intelligence: domain registration age (trust), MX and
  // SPF/DMARC (can the business's own email actually deliver?).
  const domain = await domainIntel(crawl.finalUrl ?? websiteUrl).catch(() => null);
  // Review signals from the pages already crawled: declared ratings and
  // review widgets, labelled self-reported - no paid Places key needed.
  const reviewSignals = reviewSignalsFromPages(crawl.pages);
  const reviewSummary = reviewClaim(reviewSignals);
  merged.reviews = [
    ...(merged.reviews ?? []),
    ...reviewSignals.filter((s) => s.rating !== undefined).map((s) => ({ platform: s.platform, rating: s.rating, count: s.count, source: s.source })),
  ];
  const ev = [
    makeEvidence({ collector: "crawler", kind: "measurement", claim: `Website crawled: ${crawl.pages.length} pages, reachable=${crawl.reachable}`, value: { pages: crawl.pages.map((p) => ({ url: p.url, status: p.status, ms: p.loadMs })) }, sourceUrl: audit.website_url ?? undefined }),
    makeEvidence({ collector: "content-inventory", kind: "measurement", claim: inventoryClaim(inventory), value: inventory as unknown as Record<string, unknown>, sourceUrl: websiteUrl }),
    makeEvidence({ collector: "structured-data", kind: "measurement", claim: `Structured data: ${sd.types.length ? sd.types.join(", ") : "none"} - ${sd.issues.length} issue(s), score ${Math.round(sd.score * 100)}/100`, value: { types: sd.types, issues: sd.issues, hasLocalBusiness: sd.hasLocalBusiness, score: sd.score }, sourceUrl: websiteUrl }),
    ...contradictionEvidence(crawl.pages),
    ...(reviewSummary
      ? [makeEvidence({ collector: "reviews", kind: "social", claim: reviewSummary, value: { signals: reviewSignals }, sourceUrl: websiteUrl })]
      : []),
    ...(domain && domain.status === "done"
      ? [
          makeEvidence({
            collector: "domain",
            kind: "measurement",
            claim: [
              `Domain ${domain.domain}`,
              domain.registration?.created ? `registered ${domain.registration.created.slice(0, 10)}${domain.registration.registrar ? ` (${domain.registration.registrar})` : ""}` : "registration date not published",
              `email: ${domain.emailAuth?.hasMx ? "MX configured" : "no MX"}, SPF ${domain.emailAuth?.spf ? "yes" : "no"}, DMARC ${domain.emailAuth?.dmarc ? "yes" : "no"}`,
            ].join("; "),
            value: { domain: domain.domain, registration: domain.registration, emailAuth: domain.emailAuth, records: domain.records.length },
            sourceUrl: websiteUrl,
          }),
        ]
      : []),
    ...(a11y.length
      ? [makeEvidence({ collector: "axe", kind: "measurement", claim: `Accessibility: ${a11y.length} WCAG violation type(s) - ${a11y.map((v) => `${v.id} (${v.nodes})`).slice(0, 6).join(", ")}`, value: { violations: a11y }, sourceUrl: websiteUrl })]
      : []),
    ...(crawl.sitemap.found ? [makeEvidence({ collector: "crawler", kind: "fact", claim: `Sitemap found with ${crawl.sitemap.urlCount} URLs`, sourceUrl: crawl.sitemap.url })] : []),
    ...(crawl.robots.found ? [makeEvidence({ collector: "crawler", kind: "fact", claim: `robots.txt present; ${crawl.robots.disallows.length} disallow rules`, value: { aiCrawlerRules: crawl.robots.aiCrawlerRules }, sourceUrl: new URL("/robots.txt", crawl.finalUrl).toString() })] : []),
  ];
  await repo.addEvidence(audit.id, ev);
  await repo.saveStagePayload(audit.id, "axe", { violations: a11y });
  return { status: "done", stats: { pages: crawl.pages.length, reachable: crawl.reachable, errors: crawl.errors.length, structuredData: sd.score } };
}

async function stageResearchJourneys(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  if (process.env.RESEARCH_JOURNEYS === "false") return { status: "skipped", stats: { reason: "disabled by RESEARCH_JOURNEYS" } };
  const fresh = (await repo.getAudit(audit.id)) ?? audit;
  const websiteUrl = fresh.website_url ?? audit.website_url;
  if (!websiteUrl) return { status: "skipped", stats: { reason: "no website" } };
  const results = await runCustomerJourneys({ startUrl: websiteUrl, journeys: defaultJourneys(), timeoutMs: 20_000, maxSteps: 2, log: ctx.log });
  const deadEnds = results.reduce((n, r) => n + r.deadEnds, 0);
  const reached = results.reduce((n, r) => n + r.observations.filter((o) => o.outcome === "reached").length, 0);
  await repo.addEvidence(audit.id, [
    makeEvidence({
      collector: "journeys",
      kind: "measurement",
      claim: `Customer journeys (mobile): ${reached} of ${results.length} intents reachable, ${deadEnds} dead end(s)`,
      value: { journeys: results.map((r) => ({ id: r.id, status: r.status, interactions: r.interactions, deadEnds: r.deadEnds, observations: r.observations })) },
      sourceUrl: websiteUrl,
    }),
  ]);
  return { status: "done", stats: { journeys: results.length, reached, deadEnds } };
}

async function stageResearchPlaces(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const query = [audit.business_name, audit.location, audit.country].filter(Boolean).join(" ");
  const outcome = await lookupMapsPresence(query, { businessName: audit.business_name, location: audit.location ?? undefined });
  const biRow = await repo.getBi(audit.id);
  const bi: BusinessIntelligence = biRow?.document ?? { identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] } };
  bi.maps = outcome.maps;
  if (outcome.maps?.found) {
    bi.reviews = [{ platform: "Google", rating: outcome.maps.rating, count: outcome.maps.reviewCount, source: "Google Places" }];
    if (outcome.maps.address && !bi.identity.locations.length) {
      bi.identity.locations = [{ value: { address: outcome.maps.address, city: audit.location ?? undefined }, confidence: "verified", source: "Google Places" }];
    }
  }
  bi.coverage = {
    modules: { ...(bi.coverage?.modules ?? {}), maps: outcome.status === "done" ? "done" : outcome.status === "unavailable" ? "skipped" : "failed" },
    score: 0,
  };
  bi.coverage.score = moduleScore(bi.coverage.modules);
  // Social presence from three independent sources (never read absence from a block).
  const nearby = ((await repo.getStagePayload(audit.id, "nearby")) as { places?: { name: string; social?: { platform: string; url: string }[] }[] } | null)?.places ?? [];
  const self = nearby.find((p) => p.name.toLowerCase() === audit.business_name.toLowerCase());
  const sources = socialSourcesFrom({ websiteLinks: bi.social?.map((x) => x.url ?? "").filter((u): u is string => Boolean(u)), osm: self?.social, places: outcome.maps?.social });
  const social = await researchSocial(sources, { checkUrl: process.env.RESEARCH_SOCIAL_CHECK === "false" ? async () => 0 : undefined });
  bi.social = social.presence;
  bi.coverage.modules.social = social.summary.found || social.summary.restricted ? "done" : "partial";
  if (social.presence.some((x) => x.found)) {
    await repo.addEvidence(audit.id, [
      makeEvidence({
        collector: "social",
        kind: "fact",
        claim: `Social presence: ${social.presence.filter((x) => x.found).map((x) => `${x.platform} (${x.status})`).join(", ")}${social.summary.notFound ? `; no trace of ${social.presence.filter((x) => !x.found).map((x) => x.platform).join(", ")}` : ""}`,
        value: { presence: social.presence, summary: social.summary },
        sourceUrl: social.presence.find((x) => x.url)?.url,
      }),
    ]);
  }
  await repo.saveBi(audit.id, bi, "research_places", bi.coverage.score);
  if (outcome.maps?.found) {
    await repo.addEvidence(audit.id, [
      makeEvidence({ collector: "places", kind: "map", claim: `Google Maps presence: rating ${outcome.maps.rating ?? "n/a"} from ${outcome.maps.reviewCount ?? 0} reviews`, value: outcome.maps as unknown as Record<string, unknown>, sourceUrl: "https://maps.google.com" }),
    ]);
    if (!audit.website_url && outcome.maps.website) {
      await repo.updateAudit(audit.id, { website_url: outcome.maps.website });
      ctx.log(`website discovered via Google Places: ${outcome.maps.website}`);
    }
  }
  return { status: outcome.status === "done" ? "done" : "skipped", stats: { status: outcome.status, reason: outcome.reason } };
}

function moduleScore(modules: Record<string, string>): number {
  const values = Object.values(modules);
  const done = values.filter((v) => v === "done").length;
  return values.length ? Math.round((done / values.length) * 100) / 100 : 0;
}

async function stageBiBuild(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const biRow = await repo.getBi(audit.id);
  if (!biRow) throw new Error("no BI record");
  const bi = biRow.document;
  // derive industry/business model heuristically when missing
  const text = `${bi.website?.title ?? ""} ${bi.website?.description ?? ""} ${bi.website?.textContent ?? ""}`.toLowerCase();
  if (!bi.identity.industry) {
    const guess = guessIndustry(text);
    if (guess) bi.identity.industry = { value: guess, confidence: "inferred", source: "website text" };
  }
  if (!bi.identity.businessModel) {
    bi.identity.businessModel = { value: guessBusinessModel(text, bi), confidence: "inferred", source: "website signals" };
  }
  if (bi.identity.languages === undefined && audit.language) bi.identity.languages = { value: [audit.language], confidence: "stated" };
  await repo.saveBi(audit.id, bi, "bi_build", bi.coverage?.score ?? 0);
  return { status: "done", stats: { industry: bi.identity.industry?.value, businessModel: bi.identity.businessModel?.value } };
}

export function guessIndustry(text: string): string | undefined {
  const dict: [RegExp, string][] = [
    [/plumb|leak|boiler/, "Plumbing"], [/electric|wiring/, "Electrical services"], [/dental|dentist|teeth|orthodont/, "Dental clinic"],
    [/clinic|medical|doctor|physio|healthcare/, "Healthcare"], [/lawyer|attorney|notary|legal/, "Legal services"],
    [/account|bookkeep|tax|audit service/, "Accounting"], [/restaurant|menu|kitchen|bistro/, "Hospitality"],
    [/hotel|b&b|guesthouse/, "Hospitality"], [/shop|store|checkout|cart/, "E-commerce / retail"],
    [/consult|advisory/, "Consultancy"], [/agency|marketing/, "Marketing agency"], [/real ?estate|makelaar/, "Real estate"],
    [/construction|renovat|builder|coffee/, "Construction"], [/beauty|salon|hair/, "Beauty / personal care"],
    [/saas|software|platform|api/, "Software"], [/school|training|course/, "Education"], [/garage|car repair|autoshop/, "Automotive"],
  ];
  for (const [re, label] of dict) if (re.test(text)) return label;
  return undefined;
}

/**
 * The trade used to filter nearby businesses, available even before bi_build
 * runs: an explicitly stated industry wins, then one already in the BI, then
 * the same website-text guess bi_build would make. Without this, geo and the
 * competitor survey ran with no trade and accepted every nearby business.
 */
export function effectiveIndustry(audit: { industry?: string | null }, bi: BusinessIntelligence): string | undefined {
  if (audit.industry) return audit.industry;
  if (bi.identity.industry?.value) return bi.identity.industry.value;
  const text = `${bi.website?.title ?? ""} ${bi.website?.description ?? ""} ${bi.website?.textContent ?? ""}`.toLowerCase();
  return guessIndustry(text);
}

export function guessBusinessModel(text: string, bi: BusinessIntelligence): string {
  if (bi.website?.technologies?.some((t) => ["Shopify", "WooCommerce"].includes(t.name))) return "ecommerce";
  if (/cart|checkout|shop online|add to bag/.test(text)) return "ecommerce";
  if (/book (an )?appointment|book now|reserve/.test(text)) return "local-service";
  if (/pricing|demo|solutions|enterprise|b2b/.test(text)) return "b2b";
  return "local-service";
}

async function stageResearchGeo(ctx: PipelineContext): Promise<StageOutcome> {
  if (process.env.RESEARCH_GEO === "false") return { status: "skipped", stats: { reason: "disabled by RESEARCH_GEO" } };
  const { audit, repo } = ctx;
  const biRow = await repo.getBi(audit.id);
  const bi: BusinessIntelligence = biRow?.document ?? { identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] } };
  const industry = effectiveIndustry(audit, bi);
  const coords = (audit.metadata as { coordinates?: { lat: number; lng: number } }).coordinates;
  const outcome = await researchGeo(audit.business_name, audit.location ?? bi.identity.locations[0]?.value.city, industry, coords ? { coordinates: coords } : {});
  if (outcome.location && !bi.identity.locations.length) {
    bi.identity.locations = [{ value: { city: outcome.location.displayName.split(",")[0], latitude: outcome.location.lat, longitude: outcome.location.lon }, confidence: "verified", source: "OpenStreetMap Nominatim" }];
  }
  if (outcome.competitors?.length) {
    bi.competitors = [...(bi.competitors ?? []), ...outcome.competitors];
  }
  bi.coverage = {
    modules: { ...(bi.coverage?.modules ?? {}), competitors: outcome.status === "done" ? "done" : outcome.status === "unavailable" ? "skipped" : "failed" },
    score: 0,
  };
  bi.coverage.score = moduleScore(bi.coverage.modules);
  await repo.saveBi(audit.id, bi, "research_geo", bi.coverage.score);
  if (outcome.status === "done") {
    await repo.saveStagePayload(audit.id, "nearby", { places: outcome.nearby ?? [] });
    // No-key local presence: fill what the business's own OSM listing knows
    // (address, phone, hours) when Places did not provide it.
    const self = (outcome.nearby ?? []).find((p) => p.name.toLowerCase() === audit.business_name.toLowerCase());
    if (self) {
      const existing = bi.maps ?? { found: true };
      bi.maps = {
        ...existing,
        found: existing.found || Boolean(self.website || self.phone || self.address),
        address: existing.address ?? self.address,
        phone: existing.phone ?? self.phone,
        hours: existing.hours ?? self.hours,
        website: existing.website ?? self.website,
        source: existing.source ?? "OpenStreetMap",
      };
    }
    // NAP consistency across whatever sources describe this business. It runs
    // even when no OSM listing matched - Places and the website alone can disagree.
    const nap = checkNapConsistency([
      { source: "Google Places", name: bi.maps?.name, address: bi.maps?.address, phone: bi.maps?.phone },
      { source: "OpenStreetMap", name: self?.name, address: self?.address, phone: self?.phone },
      { source: "website", name: bi.website?.title, phone: bi.website?.contactPoints?.find((c) => c.kind === "phone")?.value },
    ]);
    await repo.saveStagePayload(audit.id, "nap", nap as unknown as Record<string, unknown>);
    if (nap.problems.length) {
      await repo.addEvidence(audit.id, [
        makeEvidence({ collector: "nap", kind: "measurement", claim: `Contact details inconsistent: ${nap.problems.join("; ")}`, value: nap as unknown as Record<string, unknown>, sourceUrl: audit.website_url ?? undefined }),
      ]);
    }
    if (self) await repo.saveBi(audit.id, bi, "research_geo", bi.coverage.score);
    await repo.addEvidence(audit.id, [
      makeEvidence({
        collector: "openstreetmap",
        kind: "competitor",
        claim: `${outcome.nearby?.length ?? 0} nearby businesses found in OpenStreetMap; ${outcome.competitors?.length ?? 0} competitors summarised`,
        value: { competitors: outcome.competitors, nearby: outcome.nearby?.slice(0, 20) },
        sourceUrl: `https://www.openstreetmap.org/#map=14/${outcome.location?.lat}/${outcome.location?.lon}`,
      }),
    ]);
  }
  return { status: outcome.status === "done" ? "done" : "skipped", stats: { status: outcome.status, reason: outcome.reason, competitors: outcome.competitors?.length ?? 0 } };
}

async function stageResearchPerformance(ctx: PipelineContext): Promise<StageOutcome> {
  if (process.env.RESEARCH_LIGHTHOUSE === "false") return { status: "skipped", stats: { reason: "disabled by RESEARCH_LIGHTHOUSE" } };
  const { audit, repo } = ctx;
  if (!audit.website_url) return { status: "skipped", stats: { reason: "no website" } };
  const lh = await runLighthouse(audit.website_url, { cwd: process.cwd() });
  if (lh.status !== "done") {
    return { status: "skipped", stats: { status: lh.status, error: lh.error } };
  }
  const biRow = await repo.getBi(audit.id);
  const bi: BusinessIntelligence = biRow?.document ?? { identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] } };
  if (bi.website) {
    bi.website.performance = {
      lcpMs: lh.metrics?.lcpMs,
      cls: lh.metrics?.cls,
      tbtMs: lh.metrics?.tbtMs,
      fcpMs: lh.metrics?.fcpMs,
      score: lh.scores?.performance !== undefined ? Math.round(lh.scores.performance * 100) : undefined,
      source: "Lighthouse (local Chromium)",
    };
    const axeViolations = (await repo.getStagePayload(audit.id, "axe")) as { violations?: { id: string; impact: string; nodes: number }[] } | null;
    const rules = axeViolations?.violations ?? [];
    bi.website.accessibility = {
      violations: rules.reduce((n, v) => n + v.nodes, 0),
      byImpact: rules.reduce<Record<string, number>>((acc, v) => ((acc[v.impact] = (acc[v.impact] ?? 0) + v.nodes), acc), {}),
      rules: rules.map((v) => v.id),
    };
  }
  await repo.saveBi(audit.id, bi, "research_performance", bi.coverage?.score ?? 0);
  await repo.saveStagePayload(audit.id, "lighthouse", { scores: lh.scores, metrics: lh.metrics });
  await repo.addEvidence(audit.id, [
    makeEvidence({
      collector: "lighthouse",
      kind: "measurement",
      claim: `Lighthouse: performance ${Math.round((lh.scores?.performance ?? 0) * 100)}, accessibility ${Math.round((lh.scores?.accessibility ?? 0) * 100)}, SEO ${Math.round((lh.scores?.seo ?? 0) * 100)}, LCP ${Math.round(lh.metrics?.lcpMs ?? 0)} ms`,
      value: { scores: lh.scores, metrics: lh.metrics, opportunities: lh.opportunities },
      sourceUrl: audit.website_url,
    }),
  ]);
  return { status: "done", stats: { performance: lh.scores?.performance, lcpMs: lh.metrics?.lcpMs } };
}

async function stageResearchCompetitors(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  if (process.env.RESEARCH_COMPETITORS === "false") return { status: "skipped", stats: { reason: "disabled by RESEARCH_COMPETITORS" } };
  const biRow = await repo.getBi(audit.id);
  const bi: BusinessIntelligence = biRow?.document ?? { identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] } };
  // Each candidate keeps its OWN category/distance/brand: the comparability
  // filter must judge the competitor, not assume it matches the prospect.
  const candidates = (bi.competitors ?? []).map((c) => ({ name: c.name, url: c.url, category: c.category, distanceKm: c.distanceKm, brand: c.brand }));
  if (!candidates.some((c) => c.url)) return { status: "skipped", stats: { reason: "no competitor websites known" } };
  const home = bi.website;
  // The prospect's own measurements, saved by the website stage with the
  // same extraction the competitor survey uses, so each row compares the
  // same unit on both sides. Lighthouse is disabled here for both sides.
  const pm = ((await repo.getStagePayload(audit.id, "prospect-measures")) ?? {}) as {
    a11yViolations?: number;
    hasBooking?: boolean;
    hasContactForm?: boolean;
    hasLocalBusinessData?: boolean;
  };
  const comparison = await researchCompetitors(
    {
      name: audit.business_name,
      category: effectiveIndustry(audit, bi),
      a11yViolations: pm.a11yViolations,
      hasBooking: pm.hasBooking,
      hasContactForm: pm.hasContactForm,
      hasStructuredData: pm.hasLocalBusinessData,
      pagesCrawled: home?.pagesCrawled,
    } as never,
    candidates,
    { lighthouse: false, log: ctx.log },
  );
  bi.competitorComparison = comparison;
  bi.coverage = { modules: { ...(bi.coverage?.modules ?? {}), competitors: comparison.rows.length ? "done" : "partial" }, score: bi.coverage?.score ?? 0 };
  await repo.saveBi(audit.id, bi, "research_competitors", bi.coverage.score);
  await repo.addEvidence(audit.id, [
    makeEvidence({
      collector: "competitors",
      kind: "competitor",
      claim: `Competitor survey: ${comparison.competitors.length} measured, ${comparison.rows.length} comparable metric(s), ${comparison.rows.filter((r) => r.competitorAhead).length} where a competitor is ahead`,
      value: comparison as unknown as Record<string, unknown>,
      sourceUrl: comparison.competitors.find((c) => c.url)?.url,
    }),
  ]);
  return { status: "done", stats: { competitors: comparison.competitors.length, rows: comparison.rows.length } };
}

async function stageQuestions(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const biRow = await repo.getBi(audit.id);
  const existing = await repo.answeredValues(audit.id);
  const qs = generateQuestions(biRow?.document ?? { identity: { name: { value: audit.business_name, confidence: "stated" }, locations: [] } }, existing);
  await repo.upsertQuestions(
    audit.id,
    qs.map((x) => ({ key: x.key, section: x.section, question: x.question, why: x.why, inputType: x.inputType, options: x.options, priority: x.priority })),
  );
  return { status: "done", stats: { generated: qs.length } };
}

async function stageAwaitAnswers(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo, job } = ctx;
  const questions = await repo.listQuestions(audit.id);
  const essential = questions.filter((q) => q.priority >= 85 && q.answer_state === "unanswered");
  // Operator may start the analysis without answering everything.
  const force = Boolean((job.checkpoint as { force_analysis?: boolean }).force_analysis);
  // The preliminary audit always completes autonomously: unanswered essential
  // questions are carried into the report as open uncertainties, and the owner
  // can answer them later to refine it. Only an explicit hold pauses the pipeline.
  const hold = process.env.AWAIT_ANSWERS === "strict" && !force;
  if (essential.length > 0 && hold) {
    await repo.setStatus(audit.id, "awaiting_answers");
    return { status: "skipped", stats: { unansweredEssential: essential.map((q) => q.key) } };
  }
  return { status: "done", stats: { unanswered: questions.filter((q) => q.answer_state === "unanswered").length, essentialOpen: essential.map((q) => q.key) } };
}

export interface SpecialistDeps {
  audit: Pick<PipelineContext["audit"], "id" | "business_name" | "language">;
  repo: Pick<
    PipelineContext["repo"],
    | "getBi"
    | "answeredValues"
    | "getAssessment"
    | "saveStagePayload"
    | "saveAssessment"
    | "recordUsage"
    | "replaceFindingsFor"
  >;
  ai: PipelineContext["ai"];
  log: PipelineContext["log"];
}

/** One specialist, persisted immediately so a retry or restart never loses it. */
async function assessOne(ctx: SpecialistDeps, sp: (typeof ALL_SPECIALISTS)[number], bi: BusinessIntelligence, answers: Record<string, unknown>): Promise<void> {
  const { audit, repo, ai } = ctx;
  try {
    // Messaging evidence is deterministic and only relevant to the Web specialist.
    let messaging: string | undefined;
    if (sp === "web" && bi.website?.textContent) {
      const ma = analyzeMessaging(
        messagingEvidenceFrom({
          title: bi.website.title,
          description: bi.website.description,
          h1: bi.website.pages[0]?.h1 ?? [],
          headings: bi.website.pages.flatMap((pg) => pg.h1 ?? []),
          // No stored CTA text yet: the analyst reads the copy itself; forms only signal intent.
          ctas: bi.website.forms?.hasBooking ? ["book"] : bi.website.forms?.hasContactForm ? ["contact"] : [],
          text: bi.website.textContent,
        }),
      );
      messaging = JSON.stringify(ma);
      await repo.saveStagePayload(audit.id, "messaging", ma as unknown as Record<string, unknown>);
    }
    let compact = false;
    const { assessment, usage } = await runSpecialist(ai, bi, sp, { answers, messaging }).catch(async (firstError) => {
      compact = true;
      ctx.log(`specialist ${sp} first attempt failed: ${(firstError as Error).message}; retrying compact`);
      return runSpecialist(ai, bi, sp, { answers, messaging, compact });
    });
    if (sp === "web" && messaging) {
      // Before/after demonstrations from the same evidence (Phase 13).
      try {
        const { rewrite } = await runMessagingAnalysis(ai, {
          businessName: audit.business_name,
          language: audit.language,
          analysis: JSON.parse(messaging) as never,
          pageText: bi.website?.textContent ?? "",
        });
        await repo.saveStagePayload(audit.id, "messaging_rewrite", rewrite as unknown as Record<string, unknown>);
      } catch (e) {
        ctx.log(`messaging rewrite failed: ${(e as Error).message}`);
        // Degrade honestly: turn the deterministic analysis into one concrete
        // proposal so the report still delivers a before/after.
        const ma = JSON.parse(messaging) as { checks: { key: string; question: string; score: number; evidence: string[]; issue?: string }[] };
        const worst = ma.checks.filter((c) => c.score < 1 && c.evidence[0]).sort((a, b) => a.score - b.score)[0];
        if (worst) {
          await repo.saveStagePayload(audit.id, "messaging_rewrite", {
            summary: "The AI rewrite pass failed; this entry records only what was measured.",
            rewrites: [],
            clarify: [`${worst.question} Current wording: "${worst.evidence[0].slice(0, 160)}". ${worst.issue ?? ""}`.trim()],
            unknowns: ["No AI-generated rewrite for this audit."],
          });
        }
      }
    }
    await repo.saveAssessment(audit.id, assessment);
    await repo.recordUsage(audit.id, { stage: compact ? `${sp}-compact` : sp, ...usageFields(usage) });
    await repo.replaceFindingsFor(audit.id, [sp], assessment.findings.map((f) => ({ ...f, createdBy: "system" })));
  } catch (e) {
    ctx.log(`specialist ${sp} failed: ${(e as Error).message}`);
    await repo.saveAssessment(audit.id, {
      specialist: sp,
      status: "failed",
      summary: "This area still needs a manual review.",
      strengths: [],
      weaknesses: [],
      opportunities: [],
      findings: [],
      recommendedActions: [],
      unknowns: ["This specialist could not be assessed automatically; review manually."],
    });
    throw e;
  }
}

/** Assess `todo` with at most `limit` specialists in flight; collected results share one dossier. */
async function runSpecialists(ctx: SpecialistDeps, todo: (typeof ALL_SPECIALISTS)[number][], bi: BusinessIntelligence, answers: Record<string, unknown>, limit: number): Promise<{ done: string[]; failed: string[] }> {
  const done: string[] = [];
  const failed: string[] = [];
  const queue = [...todo];
  const lanes = Array.from({ length: Math.max(1, Math.min(limit, queue.length)) }, async () => {
    for (let sp = queue.shift(); sp; sp = queue.shift()) {
      try {
        await assessOne(ctx, sp, bi, answers);
        done.push(sp);
      } catch {
        failed.push(sp);
      }
    }
  });
  await Promise.all(lanes);
  return { done, failed };
}

export async function stageAssessSpecialists(ctx: Pick<PipelineContext, "audit" | "repo" | "ai" | "log">): Promise<StageOutcome> {
  const { audit, repo, ai } = ctx;
  const biRow = await repo.getBi(audit.id);
  const bi = biRow!.document;
  const answers = await repo.answeredValues(audit.id);
  // The dossier and answers are shared by every specialist: one read, no
  // repeated crawling or model calls for research they all need.
  const todo: (typeof ALL_SPECIALISTS)[number][] = [];
  const done: string[] = [];
  for (const sp of ALL_SPECIALISTS) {
    const existing = await repo.getAssessment(audit.id, sp);
    if (existing && existing.status === "complete") done.push(sp);
    else todo.push(sp);
  }
  // Independent specialists run concurrently (AI_CONCURRENCY, default 2):
  // each one is a separate model call with no shared state, and each result
  // is persisted the moment it finishes, so a retry or restart resumes with
  // only the missing ones.
  const limitRaw = Number(process.env.AI_CONCURRENCY ?? 2);
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.floor(limitRaw) : 2;
  const started = Date.now();
  const run = await runSpecialists({ audit, repo, ai, log: ctx.log }, todo, bi, answers, limit);
  const failed = run.failed;
  // all failed -> stage fails (retryable); some failed -> degraded but continuing
  if (todo.length > 0 && failed.length === todo.length && done.length === 0) throw new Error("all specialist assessments failed");
  return { status: "done", stats: { done: [...done, ...run.done], failed, concurrency: limit, durationMs: Date.now() - started } };
}

function usageFields(u: { provider: string; model: string; inputTokens: number; outputTokens: number; cost: number; durationMs: number; sessionId?: string }) {
  return { provider: u.provider, model: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens, cost: u.cost, durationMs: u.durationMs, sessionId: u.sessionId };
}

async function stageSynthesis(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo, ai } = ctx;
  const bi = (await repo.getBi(audit.id))!.document;
  const assessments = await repo.getAssessments(audit.id);
  if (!assessments.length) throw new Error("no assessments to synthesize");
  const { synthesis, usage } = await runSynthesis(ai, bi, assessments);
  await repo.recordUsage(audit.id, { stage: "synthesis", ...usageFields(usage) });
  await repo.saveBi(audit.id, { ...bi, notes: [...(bi.notes ?? []), `synthesis:${JSON.stringify(synthesis).slice(0, 200)}`] }, "synthesis", bi.coverage?.score ?? 0);
  await repo.saveStagePayload(audit.id, "synthesis", synthesis as unknown as Record<string, unknown>);
  return { status: "done", stats: { opportunities: synthesis.combinedOpportunities.length, conflicts: synthesis.conflicts.length } };
}

async function stageReview(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo, ai } = ctx;
  const bi = (await repo.getBi(audit.id))!.document;
  const assessments = await repo.getAssessments(audit.id);
  const synthesis = (await repo.getStagePayload(audit.id, "synthesis")) as never;
  const reviewRound = (await repo.listReviews(audit.id)).length + 1;
  const { review, usage } = await runReview(ai, bi, assessments, synthesis, reviewRound);
  await repo.recordUsage(audit.id, { stage: `review-${reviewRound}`, ...usageFields(usage) });
  await repo.saveReview(audit.id, reviewRound, review.verdict, review.objections);
  await repo.saveStagePayload(audit.id, "review", review as unknown as Record<string, unknown>);
  if (!reviewAllowsSharing(review)) {
    // Non-fatal: the report is still produced, but flagged as needing fixes before sharing.
    return { status: "done", stats: { verdict: review.verdict, blocking: review.objections.filter((o) => o.blocking).length, shareable: false } };
  }
  return { status: "done", stats: { verdict: review.verdict, shareable: true } };
}

async function stageFinance(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const answers = await repo.answeredValues(audit.id);
  const savedInputs = await repo.getFinancialInputs(audit.id);
  const inputs = {
    ...answersToFinancialInputs(answers, audit.currency),
    ...(savedInputs?.inputs ?? {}),
    currency: audit.currency,
  } as unknown as FinancialInputs;
  const o = computeAllOpportunities(inputs, "base");
  const profiles = ["conservative", "base", "optimistic"] as const;
  const scenarios = profiles.map((profile) => {
    const assumptions: ScenarioAssumptions = { adoption: 0.7, horizonMonths: 12, profile, countCapacityAsProfit: false };
    return buildScenario(o, inputs, assumptions);
  });
  for (const s of scenarios) {
    void s;
  }
  await repo.replaceBaselineScenarios(
    audit.id,
    scenarios.map((s) => ({ label: `${s.profile} baseline`, assumptions: { adoption: s.adoption, horizonMonths: s.horizonMonths }, results: s })),
  );
  await repo.saveStagePayload(audit.id, "finance_inputs", inputs as unknown as Record<string, unknown>);
  return { status: "done", stats: { profitMonthly: scenarios[1].totals.profitMonthly, paybackMonths: scenarios[1].totals.paybackMonths } };
}

async function stageReport(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const bi = (await repo.getBi(audit.id))!.document;
  const assessments = await repo.getAssessments(audit.id);
  const findings = await repo.listFindings(audit.id);
  const synthesis = (await repo.getStagePayload(audit.id, "synthesis")) as never;
  const review = (await repo.getStagePayload(audit.id, "review")) as never;
  const scenarios = ((await repo.listScenarios(audit.id)).filter((s) => s.label.endsWith("baseline")).map((s) => s.results) as never[]) ?? [];
  const questions = (await repo.listQuestions(audit.id)).map((x) => ({ key: x.key, question: x.question, state: x.answer_state, answer: x.answer }));
  const inputs = ((await repo.getStagePayload(audit.id, "finance_inputs")) ?? { currency: audit.currency }) as never;
  const evidenceRows = await repo.listEvidence(audit.id);
  const objectives = ((await repo.answeredValues(audit.id)).objective as string[] | undefined) ?? [];
  const doc = buildReport({
    auditId: audit.id,
    businessName: audit.business_name,
    websiteUrl: audit.website_url,
    industry: audit.industry,
    location: audit.location,
    language: audit.language,
    currency: audit.currency,
    bi,
    // A specialist that could not be assessed is shown explicitly (summary and
    // unknowns say so) rather than silently dropped from the report.
    assessments: assessments as SpecialistAssessment[],
    findings,
    synthesis,
    review,
    reviewRounds: 1,
    financialInputs: inputs,
    scenarios,
    questions,
    objectives,
    evidence: evidenceRows,
    messaging: ((await repo.getStagePayload(audit.id, "messaging_rewrite")) ?? undefined) as never,
  });
  await repo.saveReport(audit.id, doc);
  return { status: "done", stats: { opportunities: doc.opportunities.length } };
}

async function stageCommercial(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  const assessments = await repo.getAssessments(audit.id);
  const opportunities = assessments.flatMap((a) => a.opportunities.map((o) => ({ specialist: a.specialist, id: o.id, title: o.title, impact: o.impact, effort: o.effort })));
  const families = new Set(opportunities.map((o) => o.specialist));
  // Internal, clearly-labelled estimate. Configured package prices, when present, come from metadata.
  const packagePrices = (audit.metadata as { pricing?: Record<string, number> }).pricing ?? {};
  const doc = {
    generatedAt: new Date().toISOString(),
    label: "Internal estimate only - not OLTRIAN pricing unless configured",
    families: [...families].map((f) => ({
      specialist: f,
      package: `OLTRIAN ${f.charAt(0).toUpperCase()}${f.slice(1)} implementation`,
      setupEstimate: packagePrices[`${f}_setup`] ?? null,
      recurringEstimate: packagePrices[`${f}_recurring`] ?? null,
      effort: opportunities.filter((o) => o.specialist === f).map((o) => o.effort),
    })),
    opportunities,
    notes: ["Prices are only real when configured in audit metadata.pricing.", "Delivery effort is a planning estimate, not a quote."],
  };
  await repo.saveCommercial(audit.id, doc);
  return { status: "done", stats: { families: families.size } };
}

async function stageFinalize(ctx: PipelineContext): Promise<StageOutcome> {
  const { audit, repo } = ctx;
  await repo.setStatus(audit.id, "ready");
  await repo.logActivity(audit.id, "system", "audit.pipeline.completed", {});
  return { status: "done" };
}

const RUNNERS: Record<Stage, (ctx: PipelineContext) => Promise<StageOutcome>> = {
  research_website: stageResearchWebsite,
  research_journeys: stageResearchJourneys,
  research_places: stageResearchPlaces,
  research_geo: stageResearchGeo,
  research_performance: stageResearchPerformance,
  research_competitors: stageResearchCompetitors,
  bi_build: stageBiBuild,
  questions: stageQuestions,
  await_answers: stageAwaitAnswers,
  assess_specialists: stageAssessSpecialists,
  synthesis: stageSynthesis,
  review: stageReview,
  finance: stageFinance,
  report: stageReport,
  commercial: stageCommercial,
  finalize: stageFinalize,
};

// ---------------------------------------------------------------- pipeline driver

export interface PipelineResult {
  completed: Stage[];
  skipped: Stage[];
  stoppedAt?: Stage;
  stopReason?: "awaiting_answers";
}

/**
 * Run all stages from the first not-yet-done stage. Each stage is recorded in
 * audit_stage_runs so a restart resumes exactly where it stopped.
 */
export async function runPipeline(ctx: PipelineContext): Promise<PipelineResult> {
  const completed: Stage[] = [];
  const skipped: Stage[] = [];
  const { repo, audit, job } = ctx;
  await repo.setStatus(audit.id, "researching");
  for (const stage of STAGES) {
    if (await repo.isStageDone(audit.id, stage)) {
      skipped.push(stage);
      continue;
    }
    // await_answers is a stage that legitimately pauses the pipeline
    if (stage === "await_answers") {
      const attempt = await repo.startStage(audit.id, job.id, stage);
      const outcome = await RUNNERS[stage](ctx);
      await repo.finishStage(audit.id, stage, attempt, outcome.status === "skipped" ? "skipped" : "done", outcome.stats);
      if (outcome.status === "skipped") {
        return { completed, skipped, stoppedAt: stage, stopReason: "awaiting_answers" };
      }
      skipped.push(stage);
      continue;
    }
    const attempt = await repo.startStage(audit.id, job.id, stage);
    ctx.log(`stage ${stage} (attempt ${attempt})`);
    try {
      const outcome = await RUNNERS[stage](ctx);
      await repo.finishStage(audit.id, stage, attempt, outcome.status === "skipped" ? "skipped" : "done", outcome.stats);
      (outcome.status === "skipped" ? skipped : completed).push(stage);
      await repo.updateCheckpoint(job.id, { lastStage: stage, attempt, at: new Date().toISOString() });
    } catch (e) {
      const msg = (e as Error).message;
      await repo.finishStage(audit.id, stage, attempt, "failed", {}, msg);
      throw new Error(`stage ${stage} failed: ${msg}`);
    }
  }
  // Every stage is done (a re-claimed job skips finalize as already done), so
  // the audit must not stay in "researching": the pipeline has completed.
  await repo.setStatus(audit.id, "ready");
  return { completed, skipped };
}
