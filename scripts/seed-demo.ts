/**
 * Synthetic demonstration audit for a first run without any AI calls.
 *
 * Creates "Nordwind Dental Studio", a fictional dental clinic in Ghent, with a
 * complete business intelligence record, five specialist assessments, a synthesis,
 * a review, financial scenarios and a report - all clearly synthetic.
 *
 * Usage: npm run db:seed
 * Requires the database to be free (stop the dev server when using embedded PGlite).
 */

import { openDbForScript } from "./lib/open-db";
import { AuditRepository } from "../src/lib/db/repository";
import { migrate } from "./lib/migrate";
import type { AssessmentOutput } from "../src/ai/analysts";
import type { BusinessIntelligence, FinancialInputs, SpecialistId } from "../src/domain/types";
import { buildScenario, computeAllOpportunities } from "../src/finance/engine";
import { answersToFinancialInputs } from "../src/research/questions";
import { buildReport } from "../src/report/document";
import type { Synthesis, Review } from "../src/ai/analysts";

const DEMO_NAME = "Nordwind Dental Studio";

const bi: BusinessIntelligence = {
  identity: {
    name: { value: DEMO_NAME, confidence: "verified", source: "https://nordwind-dental.example" },
    industry: { value: "Dental clinic", confidence: "inferred", source: "website text" },
    businessModel: { value: "local-service", confidence: "inferred" },
    description: { value: "Family dental practice in Ghent with two locations, general dentistry and orthodontics.", confidence: "verified" },
    locations: [{ value: { city: "Ghent", country: "Belgium", timezone: "Europe/Brussels" }, confidence: "verified" }],
    languages: { value: ["nl", "en"], confidence: "verified" },
    currency: { value: "EUR", confidence: "stated" },
    sizeBand: { value: "small", confidence: "inferred" },
  },
  website: {
    url: "https://nordwind-dental.example",
    finalUrl: "https://nordwind-dental.example/",
    reachable: true,
    title: "Nordwind Dental Studio - Gentle dentistry in Ghent",
    description: "Modern family dentistry in Ghent. General care, orthodontics and implants.",
    pagesCrawled: 6,
    pages: [
      { url: "https://nordwind-dental.example/", status: 200, title: "Nordwind Dental Studio", h1: ["Gentle dentistry, done well"], loadMs: 820, depth: 0 },
      { url: "https://nordwind-dental.example/team", status: 200, title: "Our team", loadMs: 410, depth: 1 },
      { url: "https://nordwind-dental.example/treatments", status: 200, title: "Treatments", loadMs: 380, depth: 1 },
      { url: "https://nordwind-dental.example/pricing", status: 404, title: "Not found", loadMs: 200, depth: 1 },
      { url: "https://nordwind-dental.example/contact", status: 200, title: "Contact", loadMs: 350, depth: 1 },
      { url: "https://nordwind-dental.example/booking", status: 200, title: "Book online", loadMs: 1240, depth: 1 },
    ],
    sitemap: { found: true, url: "https://nordwind-dental.example/sitemap.xml", urlCount: 12 },
    robots: { found: true, sitemapDirectives: ["https://nordwind-dental.example/sitemap.xml"], disallows: [], aiCrawlerRules: { GPTBot: ["Disallow: /"] } },
    https: true,
    metadata: { titleLength: 55, descriptionLength: 78, hasCanonical: true, hasOpenGraph: true, hasTwitterCard: false, hasFavicon: true, hasViewport: true },
    structuredData: { types: ["Dentist", "LocalBusiness"], errors: [] },
    headings: { h1Count: 1, skippedLevels: 2 },
    images: { total: 24, missingAlt: 9, oversized: 3 },
    links: { internal: 18, external: 4, broken: 1 },
    forms: { count: 2, hasContactForm: true, hasBooking: true, hasNewsletter: false },
    technologies: [
      { name: "WordPress", category: "cms", confidence: "verified" },
      { name: "Elementor", category: "page builder", confidence: "inferred" },
      { name: "nginx", category: "web server", confidence: "verified" },
    ],
    analytics: ["Google Analytics (gtag)"],
    tracking: ["Meta Pixel"],
    socialLinks: ["https://www.facebook.com/nordwinddental", "https://www.instagram.com/nordwinddental"],
    contactPoints: [
      { kind: "phone", value: "+3291234567", confidence: "verified" },
      { kind: "email", value: "hello@nordwind-dental.example", confidence: "verified" },
      { kind: "booking", value: "booking", confidence: "verified" },
    ],
    textContent: "Family dentistry in Ghent. Book online. Emergency care available. Orthodontics, implants, hygiene.",
  },
  maps: { found: true, name: DEMO_NAME, rating: 4.6, reviewCount: 128, categories: ["Dentist"], address: "Korenmarkt 12, 9000 Ghent", phone: "+32 9 123 45 67", website: "https://nordwind-dental.example", hasPhotos: true, source: "Google Places (synthetic)" },
  reviews: [{ platform: "Google", rating: 4.6, count: 128, recency: "recent", sentiment: "positive", source: "Google Places (synthetic)" }],
  social: [
    { platform: "facebook", url: "https://www.facebook.com/nordwinddental", found: true },
    { platform: "instagram", url: "https://www.instagram.com/nordwinddental", found: true },
  ],
  systems: [
    { category: "booking", name: "Online booking widget", confidence: "verified" },
    { category: "phone", name: "Front-desk reception", confidence: "inferred" },
    { category: "accounting", name: "Practice management software", confidence: "unknown" },
  ],
  objectives: { value: ["fewer missed enquiries", "less admin"], confidence: "stated", source: "owner" },
  unknowns: ["No owner-provided financials yet.", "Reception workload not measured.", "No access to internal practice software."],
  coverage: { modules: { website: "done", maps: "done", searchVisibility: "skipped", competitors: "skipped" }, score: 0.5 },
  competitors: [
    { name: "Example Dental Group", reason: "ranks for 'dentist Ghent'", strengths: ["strong reviews", "fast booking"], gaps: ["no implant page"], confidence: "inferred" },
  ],
};

const answers: Record<string, unknown> = {
  objective: ["customers", "less_admin", "missed"],
  monthly_revenue: 42000,
  gross_margin: 0.55,
  average_transaction_value: 320,
  monthly_enquiries: 260,
  monthly_customers: 210,
  close_rate: 0.6,
  hourly_labor_cost: 55,
  weekly_working_hours: 46,
  staff_count: 8,
  missed_calls: 40,
  who_answers: "receptionist",
  receptionist_cost: 3200,
  appointment_capacity: 420,
  current_appointments: 390,
  monthly_visitors: 3200,
  current_conversion_rate: 0.08,
  marketing_spend: 900,
  admin_hours_weekly: 14,
  biggest_manual_task: "Insurance claims and patient reminders",
};

const assessmentData: Record<SpecialistId, Omit<AssessmentOutput, "opportunities" | "findings"> & { opportunities: string[]; findings: [string, string, string][] }> = {
  web: {
    summary: "Solid, fast site with real trust signals, but the booking journey leaks interest: a 404 pricing page, missing alt text and a slow booking page.",
    score: 71,
    strengths: ["HTTPS and clean metadata", "Online booking exists", "Local business schema present"],
    weaknesses: ["Pricing page returns 404", "Booking page is the slowest page", "9 of 24 images lack alt text", "No Twitter card"],
    recommendedActions: ["Fix the 404 pricing link", "Speed up the booking page", "Add alt text and a shared social card"],
    unknowns: ["No analytics access, so real conversion is estimated."],
    opportunities: ["web-1"],
    findings: [
      ["technical", "Broken pricing link (404)", "medium"],
      ["performance", "Booking page loads slowest (1240 ms)", "medium"],
      ["accessibility", "9 images missing alt text", "low"],
    ],
  },
  spark: {
    summary: "Good local footprint (4.6 stars, 128 reviews) but AI crawlers are blocked in robots.txt and content is thin on treatment pages, limiting search reach.",
    score: 64,
    strengths: ["Strong Google rating", "Active Facebook and Instagram", "Google Analytics installed"],
    weaknesses: ["GPTBot disallowed - invisible to AI search", "Thin treatment content", "Meta Pixel without consent banner evidence"],
    recommendedActions: ["Allow AI crawlers if you want AI search visibility", "Expand treatment pages with FAQ content", "Add review-request automation"],
    unknowns: ["Ad spend and keyword rankings not available."],
    opportunities: ["spark-1"],
    findings: [
      ["visibility", "AI crawlers blocked by robots.txt", "high"],
      ["content", "Treatment pages have thin content", "medium"],
      ["reputation", "128 Google reviews - strong", "strength"],
    ],
  },
  scout: {
    summary: "Demand is already inbound-heavy; the real gap is conversion of enquiries, so outbound prospecting is not the priority. Referral partnerships with local GPs are the clearest lead source.",
    score: 66,
    strengths: ["Steady inbound demand", "High-intent local search"],
    weaknesses: ["No referral partner process", "No CRM for enquiry follow-up"],
    recommendedActions: ["Set up a simple patient CRM", "Create a GP referral programme"],
    unknowns: ["Patient lifetime value not provided."],
    opportunities: ["scout-1"],
    findings: [
      ["sales", "No follow-up system for enquiries", "high"],
      ["market", "Referral partnerships untapped", "medium"],
    ],
  },
  echo: {
    summary: "A receptionist handles calls but 40 enquiries a month are missed; after-hours and reminders are the biggest recoverable losses.",
    score: 58,
    strengths: ["Human receptionist for complex conversations"],
    weaknesses: ["40 missed enquiries/month", "No after-hours handling", "Manual reminders"],
    recommendedActions: ["Add after-hours AI coverage", "Automate appointment reminders", "Track missed calls"],
    unknowns: ["Exact share of missed calls vs forms."],
    opportunities: ["echo-1", "echo-2"],
    findings: [
      ["communication", "40 missed enquiries per month", "critical"],
      ["communication", "Manual reminders create no-shows", "high"],
      ["communication", "Receptionist cost €3,200/month", "info"],
    ],
  },
  ollie: {
    summary: "Administration eats 14 hours a week, mostly insurance claims and reminders - both highly automatable within the existing practice software.",
    score: 61,
    strengths: ["Practice software already centralises patient data"],
    weaknesses: ["Manual insurance claims", "Manual reminders", "No integration between booking and admin"],
    recommendedActions: ["Automate reminders first (fast win)", "Integrate claims processing", "Keep clinical work human"],
    unknowns: ["Which practice management software is used."],
    opportunities: ["ollie-1"],
    findings: [
      ["automation", "Insurance claims done manually", "high"],
      ["automation", "Reminders are copy-paste", "medium"],
    ],
  },
};

const synthesis: Synthesis = {
  executiveSummary:
    "Nordwind Dental Studio has a credible, well-reviewed local presence and a fast website. The biggest recoverable value is not more marketing but capturing demand it already has: 40 missed enquiries a month, manual reminders and 14 hours of weekly admin. Fixing response and follow-up first, then automating the admin behind it, is worth more than new acquisition spend - and it needs only Echo and Ollie to start, with Web fixes as quick wins.",
  combinedOpportunities: [
    { id: "syn-1", specialist: "synthesis", title: "Enquiry-to-appointment loop", description: "After-hours AI coverage (Echo) books into the calendar, and Ollie automates the confirmation + reminder sequence - one loop, three gains: fewer no-shows, more booked patients, less admin.", impact: "high", effort: "medium", confidence: "inferred", dependsOn: ["echo-1", "ollie-1"] },
    { id: "syn-2", specialist: "synthesis", title: "Trust-to-booking conversion", description: "Strengthen treatment pages with FAQ content (Spark) and fix the pricing 404 + booking speed (Web) so more of the existing 3,200 visitors convert.", impact: "medium", effort: "low", confidence: "inferred", dependsOn: ["spark-1", "web-1"] },
  ],
  dependencies: [{ from: "echo-1", to: "ollie-1", reason: "Reminder automation needs a reliable booking intake first." }],
  conflicts: [{ between: ["spark", "echo"], issue: "Spark wants more traffic while Echo is already short of capacity to answer it.", resolution: "Do Echo first; scale traffic only after response capacity is fixed." }],
  recommendedSpecialists: ["echo", "ollie", "web"],
  unnecessarySpecialists: ["scout"],
  sequencing: [
    { phase: "Quick wins", horizon: "immediate", actions: ["Fix the pricing 404", "Start tracking missed calls", "Turn on reminder templates"] },
    { phase: "Core loop", horizon: "30d", actions: ["After-hours AI receptionist", "Automated reminders and confirmations"] },
    { phase: "Admin relief", horizon: "60d", actions: ["Automate insurance claim preparation", "Integrate booking with admin"] },
    { phase: "Growth", horizon: "90d", actions: ["Expand treatment content", "Speed up booking page", "GP referral programme"] },
  ],
  openQuestions: ["What is the practice management software?", "What share of missed enquiries are calls vs forms?"],
};

const review: Review = {
  verdict: "pass_with_notes",
  objections: [
    { id: "r1", severity: "low", target: "synthesis.executiveSummary", issue: "The 40 missed enquiries figure comes from the owner's estimate, not measurement.", evidence: "Dossier: missed_calls is stated, not verified.", suggestedFix: "Label it as an owner estimate.", blocking: false },
    { id: "r2", severity: "medium", target: "echo assessment", issue: "Receptionist cost saving must not be presented as a full replacement.", evidence: "calcReception assumes 35% partial takeover.", suggestedFix: "Frame as hybrid coverage.", blocking: false },
  ],
  coverageNotes: ["Google Maps via synthetic data", "No search visibility data"],
};

const findings: [SpecialistId, string, string, string, string][] = [
  ["echo", "communication", "40 missed enquiries per month", "critical", "Owner-estimated; exact split of calls vs forms unknown."],
  ["echo", "communication", "Manual reminders create no-shows", "high", "No automated reminder sequence detected."],
  ["web", "technical", "Broken pricing link (404)", "medium", "https://nordwind-dental.example/pricing returns 404."],
  ["spark", "visibility", "AI crawlers blocked by robots.txt", "high", "robots.txt disallows GPTBot entirely."],
  ["ollie", "automation", "Insurance claims done manually", "high", "14 h/week administrative load reported."],
  ["web", "performance", "Fast site overall", "strength", "Average page under 500 ms except booking."],
  ["spark", "reputation", "128 Google reviews at 4.6", "strength", "Verified via Google Places (synthetic)."],
];

async function main() {
  const db = await openDbForScript();
  await migrate(db);
  const repo = new AuditRepository(db);

  const existing = await db.one<{ id: string }>("select id from audits where business_name = $1", [DEMO_NAME]);
  if (existing) {
    console.log(`Demo audit already exists: ${existing.id}`);
    await db.close();
    return;
  }

  const audit = await repo.createAudit({
    businessName: DEMO_NAME,
    websiteUrl: bi.website!.url,
    location: "Ghent",
    country: "Belgium",
    language: "nl",
    currency: "EUR",
    industry: "Dental clinic",
    businessModel: "local-service",
    source: "demo",
    metadata: { synthetic: true, note: "Seeded demonstration data - not a real business." },
  });

  await repo.saveBi(audit.id, bi, "seed", 0.5, 0.6);

  const questions = [
    ["objective", "goals", "What do you most want from the business in the next 12 months?", "multiselect"],
    ["monthly_revenue", "money", "Roughly what is your monthly revenue?", "currency"],
    ["gross_margin", "money", "What gross margin do you earn on an average sale?", "percent"],
    ["average_transaction_value", "money", "What is an average customer worth (one job/order/deal)?", "currency"],
    ["monthly_enquiries", "communication", "How many enquiries (calls, forms, messages) do you get per month?", "number"],
    ["missed_calls", "communication", "How many calls or enquiries do you miss in a typical month?", "number"],
    ["who_answers", "communication", "Who answers incoming calls and messages today?", "select"],
    ["receptionist_cost", "communication", "What do you pay monthly for reception/answering, if anything?", "currency"],
    ["admin_hours_weekly", "operations", "How many hours per week go to administration (invoices, quotes, email, data entry)?", "number"],
  ] as const;
  await repo.upsertQuestions(audit.id, questions.map(([key, section, question, inputType]) => ({ key, section, question, inputType, priority: 90 })));
  for (const [k, v] of Object.entries(answers)) {
    const q = questions.find((x) => x[0] === k);
    if (q) await repo.answerQuestion(audit.id, k, v, "answered", "demo");
  }

  const inputs = answersToFinancialInputs(answers, "EUR") as unknown as FinancialInputs;
  inputs.adminTasks = [
    { id: "claims", name: "Insurance claims", frequencyPerMonth: 60, minutesPerExecution: 10, employeesInvolved: 1, hourlyCost: 55, automationFeasibility: 0.8, savingsShare: 0.75, implementation: "medium" },
    { id: "reminders", name: "Appointment reminders", frequencyPerMonth: 380, minutesPerExecution: 2, employeesInvolved: 1, hourlyCost: 40, automationFeasibility: 0.95, savingsShare: 0.9, implementation: "low" },
  ];
  await repo.saveFinancialInputs(audit.id, inputs as unknown as Record<string, unknown>, "seed");

  // assessments + findings
  const assessments = [] as Awaited<ReturnType<typeof repo.getAssessments>>;
  for (const sp of Object.keys(assessmentData) as SpecialistId[]) {
    const d = assessmentData[sp];
    const a = {
      specialist: sp,
      status: "complete" as const,
      summary: d.summary,
      score: d.score,
      strengths: d.strengths,
      weaknesses: d.weaknesses,
      opportunities: d.opportunities.map((o, i) => ({
        id: o,
        specialist: sp,
        title: ["Conversion and journey fixes", "Visibility and content", "Referral partnership", "After-hours coverage", "Automate reminders and claims"][i + ["web", "spark", "scout", "echo", "ollie"].indexOf(sp)],
        description: "Synthetic demo opportunity.",
        impact: "high" as const,
        effort: "medium" as const,
        confidence: "inferred" as const,
        dependsOn: [],
        evidenceIds: [],
      })),
      findings: d.findings.map(([category, title, severity], i) => ({
        id: `${sp}-${i}`,
        specialist: sp,
        category,
        title,
        detail: undefined,
        severity: severity as "critical" | "high" | "medium" | "low" | "info" | "strength",
        confidence: "inferred" as const,
        evidenceIds: [],
      })),
      recommendedActions: d.recommendedActions,
      unknowns: d.unknowns,
    };
    assessments.push(a);
    await repo.saveAssessment(audit.id, a);
  }
  // normalize finding rows
  for (const [sp, cat, title, sev, detail] of findings) {
    await repo.replaceFindingsFor(audit.id, [], [{ specialist: sp, category: cat, title, detail, severity: sev, confidence: "inferred" }]);
  }
  await repo.saveStagePayload(audit.id, "synthesis", synthesis as unknown as Record<string, unknown>);
  await repo.saveReview(audit.id, 1, review.verdict, review.objections);
  await repo.saveStagePayload(audit.id, "review", review as unknown as Record<string, unknown>);

  const opps = computeAllOpportunities(inputs, "base");
  const scenarios = (["conservative", "base", "optimistic"] as const).map((profile) =>
    buildScenario(opps, inputs, { adoption: 0.7, horizonMonths: 12, profile, countCapacityAsProfit: false }),
  );
  for (const s of scenarios) await repo.saveScenario(audit.id, `${s.profile} baseline`, s.profile === "base", { adoption: s.adoption }, s);

  const findingRows = await repo.listFindings(audit.id);
  const doc = buildReport({
    auditId: audit.id,
    businessName: DEMO_NAME,
    websiteUrl: bi.website!.url,
    industry: "Dental clinic",
    location: "Ghent",
    language: "nl",
    currency: "EUR",
    bi,
    assessments,
    findings: findingRows,
    synthesis,
    review,
    reviewRounds: 1,
    financialInputs: inputs,
    scenarios,
    questions: questions.map(([key, , question]) => ({ key, question, state: answers[key] !== undefined ? "answered" : "unanswered", answer: answers[key] })),
    objectives: (answers.objective as string[]) ?? [],
    evidence: [
      { id: "ev1", claim: "Website reachable, 6 pages crawled", source_url: bi.website!.url, confidence: "verified", collector: "crawler", observed_at: new Date().toISOString() },
      { id: "ev2", claim: "Google rating 4.6 from 128 reviews", source_url: "https://maps.google.com", confidence: "verified", collector: "places", observed_at: new Date().toISOString() },
      { id: "ev3", claim: "Owner reports 40 missed enquiries/month", source_url: undefined as unknown as string, confidence: "stated", collector: "questionnaire", observed_at: new Date().toISOString() },
    ],
  });
  await repo.saveReport(audit.id, doc);
  await repo.approveReport(audit.id, "demo");
  await repo.setStatus(audit.id, "ready");
  console.log(`Seeded demo audit ${audit.id}`);
  console.log(`Open http://localhost:3300/audits/${audit.id}`);
  await db.close();
}

void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
