/**
 * Domain model for OLTRIAN AUDIT.
 *
 * One audit = one business. Everything the research engine learns lands in a single
 * BusinessIntelligence record; every specialist reads from it instead of re-scraping.
 * Every non-trivial claim carries a confidence label and optional evidence ids.
 */

export const SPECIALISTS = ["ollie", "web", "spark", "scout", "echo"] as const;
export type SpecialistId = (typeof SPECIALISTS)[number];

/** How much we trust a claim. */
export type Confidence = "verified" | "stated" | "inferred" | "estimate" | "unknown";

export interface Sourced<T> {
  value: T;
  confidence: Confidence;
  /** Human-readable provenance, e.g. "https://acme.be (JSON-LD Organization)". */
  source?: string;
  evidenceIds?: string[];
  observedAt?: string;
}

export interface BusinessIdentity {
  name: Sourced<string>;
  legalName?: Sourced<string>;
  industry?: Sourced<string>;
  businessModel?: Sourced<string>; // local-service | ecommerce | b2b | clinic | hospitality | saas | consultancy | ...
  description?: Sourced<string>;
  locations: Sourced<BusinessLocation>[];
  languages?: Sourced<string[]>;
  currency?: Sourced<string>; // ISO 4217
  foundedYear?: Sourced<number>;
  sizeBand?: Sourced<string>; // micro | small | medium | large
  ownership?: Sourced<string>;
}

export interface BusinessLocation {
  label?: string;
  address?: string;
  city?: string;
  region?: string;
  country?: string;
  postalCode?: string;
  timezone?: string;
  latitude?: number;
  longitude?: number;
}

export interface ContactPoint {
  kind: "phone" | "email" | "whatsapp" | "form" | "booking" | "chat" | "social";
  value: string;
  label?: string;
  confidence: Confidence;
  source?: string;
}

export interface WebsitePageSummary {
  url: string;
  status: number;
  title?: string;
  description?: string;
  h1?: string[];
  wordCount?: number;
  loadMs?: number;
  bytes?: number;
  depth: number;
  error?: string;
}

export interface WebsiteFindings {
  url: string;
  reachable: boolean;
  finalUrl?: string;
  title?: string;
  description?: string;
  pagesCrawled: number;
  pages: WebsitePageSummary[];
  sitemap?: { found: boolean; url?: string; urlCount?: number };
  robots?: { found: boolean; raw?: string; sitemapDirectives: string[]; disallows: string[]; aiCrawlerRules: Record<string, string[]> };
  /** AI discovery: llms.txt presence and whether AI crawlers are allowed. */
  aiVisibility?: {
    llmsTxt: boolean;
    aiCrawlersAllowed: string[];
    aiCrawlersBlocked: string[];
    verdict: "open" | "partly-blocked" | "blocked" | "unknown";
  };
  https?: boolean;
  securityHeaders?: Record<string, string | null>;
  metadata?: {
    titleLength?: number;
    descriptionLength?: number;
    hasCanonical?: boolean;
    hasOpenGraph?: boolean;
    hasTwitterCard?: boolean;
    hasFavicon?: boolean;
    hasViewport?: boolean;
  };
  structuredData?: { types: string[]; errors: string[] };
  headings?: { h1Count: number; skippedLevels: number };
  images?: { total: number; missingAlt: number; oversized: number };
  links?: { internal: number; external: number; broken: number };
  forms?: { count: number; hasContactForm: boolean; hasBooking: boolean; hasNewsletter: boolean };
  technologies?: { name: string; category?: string; confidence: Confidence }[];
  analytics?: string[];
  tracking?: string[];
  socialLinks?: string[];
  contactPoints?: ContactPoint[];
  accessibility?: { violations: number; byImpact: Record<string, number>; rules?: string[] };
  performance?: { lcpMs?: number; cls?: number; tbtMs?: number; fcpMs?: number; score?: number; source?: string };
  design?: { viewportScreenshots: number; notes: string[] };
  textContent?: string; // condensed, for AI reading
}

export interface SearchVisibility {
  engine: string;
  query: string;
  found: boolean;
  position?: number;
  notes?: string;
}

export interface MapsPresence {
  found: boolean;
  name?: string;
  rating?: number;
  reviewCount?: number;
  categories?: string[];
  address?: string;
  phone?: string;
  website?: string;
  hours?: string;
  hasPhotos?: boolean;
  /** Social profile URLs reported by the source (Places), when available. */
  social?: { platform: string; url: string }[];
  source?: string;
}

export interface ReviewSignal {
  platform: string;
  rating?: number;
  count?: number;
  recency?: string;
  sentiment?: string;
  source?: string;
}

export interface SocialPresence {
  platform: string;
  url?: string;
  found: boolean;
  followers?: number;
  lastActivity?: string;
  /**
   * How this was established. "verified" = URL reachable now;
   * "listed" = URL found in a public listing but not fetched;
   * "not_found" = research completed and found nothing;
   * "restricted" = platform blocks automated access (never read as absence).
   */
  status?: "verified" | "listed" | "not_found" | "restricted";
  source?: string;
}

export interface CompetitorSummary {
  name: string;
  url?: string;
  reason: string;
  strengths: string[];
  gaps: string[];
  confidence: Confidence;
  /** The competitor's own OSM category and distance - used to judge comparability. */
  category?: string;
  distanceKm?: number;
  brand?: string;
}

/** One competitor measured with the same collectors as the prospect. */
export interface CompetitorProfile {
  name: string;
  url?: string;
  distanceKm?: number;
  category?: string;
  crawled: boolean;
  reachable?: boolean;
  pagesCrawled?: number;
  lighthouse?: { performance?: number; seo?: number; accessibility?: number };
  a11yViolations?: number;
  hasBooking?: boolean;
  hasContactForm?: boolean;
  hasStructuredData?: boolean;
  servicePages?: number;
  measuredAt: string;
  sources: string[];
}

/** Evidence-only comparison: a row exists only when both sides were measured. */
export interface CompetitorComparisonRow {
  metric: string;
  prospect: string;
  /** Each cell keeps its source URL so any value can be traced back. */
  competitors: { name: string; value: string; source?: string }[];
  /** True when at least one competitor beats the prospect on this metric. */
  competitorAhead: boolean;
  sources: string[];
}

export interface CompetitorComparison {
  competitors: CompetitorProfile[];
  rows: CompetitorComparisonRow[];
  collectedAt: string;
  limitations: string[];
}

export interface DetectedSystems {
  category: string; // crm | invoicing | booking | ecommerce | phone | email | accounting | scheduling | chat
  name: string;
  confidence: Confidence;
}

export interface Opportunity {
  id: string;
  specialist: SpecialistId | "synthesis";
  title: string;
  description: string;
  impact: "high" | "medium" | "low";
  effort: "high" | "medium" | "low";
  confidence: Confidence;
  evidenceIds?: string[];
  dependsOn?: string[];
}

/** Everything we know about the business, shared by all specialists. */
export interface BusinessIntelligence {
  identity: BusinessIdentity;
  website?: WebsiteFindings;
  maps?: MapsPresence;
  reviews?: ReviewSignal[];
  social?: SocialPresence[];
  searchVisibility?: SearchVisibility[];
  competitors?: CompetitorSummary[];
  systems?: DetectedSystems[];
  objectives?: Sourced<string[]>;
  constraints?: string[];
  customerProvided?: Record<string, unknown>;
  opportunities?: Opportunity[];
  unknowns?: string[];
  coverage?: { modules: Record<string, "done" | "partial" | "failed" | "skipped">; score: number };
  /** Measured competitor comparison (same pipeline as the prospect). */
  competitorComparison?: CompetitorComparison;
  /** What the crawled pages cover (services, pricing, blog), measured. */
  contentInventory?: {
    pages: { url: string; title?: string; kind: string; words: number }[];
    counts: Record<string, number>;
    services: string[];
    hasPricing: boolean;
    hasBlog: boolean;
    words: number;
  };
  notes?: string[];
}

/** Structured finding stored in the database and shown in the report. */
export interface Finding {
  id: string;
  specialist: SpecialistId | "research" | "synthesis" | "review";
  category: string;
  title: string;
  detail?: string;
  severity: "critical" | "high" | "medium" | "low" | "info" | "strength";
  confidence: Confidence;
  evidenceIds: string[];
  data?: Record<string, unknown>;
}

export interface SpecialistAssessment {
  specialist: SpecialistId;
  status: "pending" | "running" | "complete" | "degraded" | "failed";
  summary: string;
  score?: number;
  strengths: string[];
  weaknesses: string[];
  opportunities: Opportunity[];
  findings: Finding[];
  recommendedActions: string[];
  unknowns: string[];
}

/** Owner answers to the discovery questionnaire, keyed by question key. */
export type AnswerState = "unanswered" | "answered" | "unknown" | "not_applicable" | "skipped";

export interface QuestionAnswer {
  key: string;
  state: AnswerState;
  value?: unknown;
  answeredAt?: string;
  answeredBy?: string;
}

export interface AuditQuestion {
  id: string;
  key: string;
  section: string;
  question: string;
  why?: string;
  inputType: "number" | "currency" | "percent" | "text" | "select" | "multiselect" | "boolean";
  options?: { value: string; label: string }[];
  answer?: QuestionAnswer;
  priority: number;
  generatedBy: "system" | "ai" | "operator";
}

/** One editable administrative task for the Ollie automation model. */
export interface AdminTask {
  id: string;
  name: string;
  description?: string;
  frequencyPerMonth: number;
  minutesPerExecution: number;
  employeesInvolved: number;
  hourlyCost: number;
  existingSoftware?: string;
  /** 0..1 how much of the task a realistic automation could take over. */
  automationFeasibility: number;
  /** 0..1 share of the automated time that becomes real savings (rest is oversight). */
  savingsShare?: number;
  requiresHumanOversight?: boolean;
  implementation: "low" | "medium" | "high";
}

/** All numeric inputs the financial engine understands. */
export interface FinancialInputs {
  currency: string;
  /** Revenue context */
  monthlyRevenue?: number;
  grossMargin?: number;      // 0..1
  contributionMargin?: number; // 0..1, falls back to grossMargin
  averageTransactionValue?: number;
  averageDealValue?: number;
  closeRate?: number;        // 0..1 for enquiries -> customers
  /** Traffic + conversion */
  monthlyVisitors?: number;
  currentConversionRate?: number; // 0..1 visitors -> enquiries/orders
  /** Enquiries + communication */
  monthlyEnquiries?: number;
  monthlyCustomers?: number;
  missedCallsPerMonth?: number;
  missedEnquiriesPerMonth?: number;
  missedEnquiryRecoveryRate?: number; // 0..1 realistically recovered by faster response
  averageResponseHours?: number;
  receptionistCostMonthly?: number;
  receptionistHoursWeekly?: number;
  receptionistHourlyCost?: number;
  /** Capacity */
  staffCount?: number;
  weeklyWorkingHours?: number;
  appointmentCapacityMonthly?: number;
  currentAppointmentsMonthly?: number;
  jobDurationHours?: number;
  /** Labor */
  hourlyLaborCost?: number;
  billableHourlyRate?: number;
  adminTasks?: AdminTask[];
  /** Marketing + acquisition */
  marketingSpendMonthly?: number;
  customerAcquisitionCost?: number;
  /** Lead generation */
  outboundMeetingsPerMonth?: number;
  outboundCloseRate?: number;
  /** Implementation economics */
  implementationCost?: number;
  recurringCostMonthly?: number;
}

export interface ScenarioAssumptions {
  /** Global adoption factor applied to every opportunity (0..1). */
  adoption: number;
  /** Months over which benefits are realized. */
  horizonMonths: number;
  /** Conservative/base/optimistic multipliers per opportunity. */
  profile: "conservative" | "base" | "optimistic";
  /** Include labor capacity value in profit if true, else only real cash savings. */
  countCapacityAsProfit: boolean;
}

export interface OpportunityResult {
  id: string;
  specialist: SpecialistId | "synthesis" | "ollie" | "echo";
  title: string;
  /** Gross monthly value before constraints and margins. */
  grossMonthly: number;
  /** Value after capacity and double-count constraints. */
  netMonthly: number;
  /** The part of netMonthly that is cash (cost savings) vs capacity (freed time). */
  cashMonthly: number;
  capacityHoursMonthly: number;
  /** Profit contribution (revenue opportunities x margin). */
  profitMonthly: number;
  assumptions: string[];
  warnings: string[];
  inputs: Record<string, number>;
}

export interface ScenarioResult {
  currency: string;
  profile: ScenarioAssumptions["profile"];
  adoption: number;
  horizonMonths: number;
  opportunities: OpportunityResult[];
  totals: {
    grossMonthly: number;
    netMonthly: number;
    profitMonthly: number;
    cashMonthly: number;
    capacityHoursMonthly: number;
    implementationCost: number;
    recurringCostMonthly: number;
    netProfitFirstYear: number;
    roiPercent: number | null;
    paybackMonths: number | null;
  };
  warnings: string[];
  assumptions: string[];
}
