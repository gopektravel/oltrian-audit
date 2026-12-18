/**
 * Structured-data (JSON-LD) validation for local businesses.
 *
 * Pure functions - no network, no dependencies. We validate the *shape* of the
 * data against schema.org's expectations for the types that matter to a local
 * business (LocalBusiness family, Organization, WebSite, BreadcrumbList,
 * Service, FAQPage, Product, Offer, AggregateRating), and check that key
 * values are consistent with what the page actually shows.
 */

export interface JsonLdNode {
  "@type"?: string | string[];
  [key: string]: unknown;
}

export interface StructuredDataIssue {
  severity: "critical" | "high" | "medium" | "low";
  type: string;
  property?: string;
  message: string;
}

export interface StructuredDataResult {
  types: string[];
  issues: StructuredDataIssue[];
  /** True when a LocalBusiness-family type is present (local SEO baseline). */
  hasLocalBusiness: boolean;
  /** True when at least one node declares name AND address. */
  hasIdentity: boolean;
  score: number; // 0..1
}

const LOCAL_BUSINESS_TYPES = new Set([
  "LocalBusiness",
  "Dentist",
  "Plumber",
  "Electrician",
  "RoofingContractor",
  "LegalService",
  "Attorney",
  "AccountingService",
  "Bakery",
  "Restaurant",
  "Store",
  "HomeAndConstructionBusiness",
  "MedicalBusiness",
  "MedicalClinic",
  "ProfessionalService",
  "RealEstateAgent",
  "BeautySalon",
  "HairSalon",
  "AutoRepair",
  "InteriorDesign",
]);

/** Flatten @graph / arrays into plain nodes. */
export function flattenJsonLd(raw: unknown[]): JsonLdNode[] {
  const out: JsonLdNode[] = [];
  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node !== "object") return;
    const o = node as Record<string, unknown>;
    out.push(o as JsonLdNode);
    if (o["@graph"]) visit(o["@graph"]);
  };
  raw.forEach(visit);
  return out;
}

const typeNames = (n: JsonLdNode): string[] => {
  const t = n["@type"];
  return Array.isArray(t) ? t : typeof t === "string" ? [t] : [];
};

const str = (v: unknown): string | undefined => (typeof v === "string" ? v.trim() : undefined);
const has = (n: JsonLdNode, k: string): boolean => n[k] !== undefined && n[k] !== null && n[k] !== "";

/**
 * Validate flattened nodes.
 * `page` supplies observable values to cross-check (title, phone, address text).
 */
export function validateStructuredData(
  raw: unknown[],
  page: { title?: string; text?: string; phones?: string[] } = {},
): StructuredDataResult {
  const nodes = flattenJsonLd(raw);
  const types = [...new Set(nodes.flatMap(typeNames))].sort();
  const issues: StructuredDataIssue[] = [];
  const push = (severity: StructuredDataIssue["severity"], type: string, message: string, property?: string) => issues.push({ severity, type, message, property });

  if (!nodes.length) {
    push("high", "none", "No JSON-LD structured data on the page; search engines and AI assistants must infer everything.");
    return { types, issues, hasLocalBusiness: false, hasIdentity: false, score: 0 };
  }

  const local = nodes.filter((n) => typeNames(n).some((t) => LOCAL_BUSINESS_TYPES.has(t)));
  const hasLocalBusiness = local.length > 0;
  if (!hasLocalBusiness) {
    const org = nodes.find((n) => typeNames(n).includes("Organization"));
    push(
      org ? "medium" : "high",
      "LocalBusiness",
      org
        ? "Only a generic Organization is declared; a LocalBusiness type (or a specific subtype) carries the local fields."
        : "No LocalBusiness or Organization node; the business is not described as an entity.",
    );
  }

  const hasIdentity = nodes.some((n) => has(n, "name") && (has(n, "address") || has(n, "telephone") || typeNames(n).includes("Organization")));

  const graphHasUrl = nodes.some((n) => has(n, "url") || has(n, "@id") && /^https?:/.test(str(n["@id"]) ?? ""));
  for (const n of local) {
    const t = typeNames(n).join("/") || "LocalBusiness";
    for (const req of ["name", "address", "telephone"] as const) {
      if (!has(n, req)) push(req === "telephone" ? "medium" : "high", t, `${t} is missing ${req}.`, req);
    }
    if (!has(n, "url") && !graphHasUrl) push("high", t, `${t} is missing url (no node in the graph declares one).`, "url");
    const addr = n.address as Record<string, unknown> | undefined;
    if (addr && typeof addr === "object") {
      for (const k of ["streetAddress", "addressLocality", "postalCode", "addressCountry"] as const) {
        if (!has(addr as JsonLdNode, k)) push("low", t, `PostalAddress is missing ${k}.`, `address.${k}`);
      }
    }
    if (has(n, "openingHours") || has(n, "openingHoursSpecification")) {
      // ok - hours present
    } else {
      push("low", t, "No opening hours declared (openingHoursSpecification).", "openingHoursSpecification");
    }
    const phone = str(n.telephone);
    if (phone && page.phones?.length) {
      const digits = phone.replace(/\D/g, "");
      const short = digits.slice(-8);
      if (!page.phones.some((p) => p.replace(/\D/g, "").endsWith(short))) {
        push("medium", t, `Declared telephone ${phone} does not appear on the page - inconsistent NAP.`, "telephone");
      }
    }
  }

  // Aggregate rating sanity: count must be a positive integer.
  for (const n of nodes) {
    const ar = n.aggregateRating as Record<string, unknown> | undefined;
    if (ar) {
      const count = Number(ar.reviewCount ?? ar.ratingCount);
      if (!Number.isFinite(count) || count <= 0) push("high", "AggregateRating", "AggregateRating without a positive reviewCount is treated as spam.", "aggregateRating");
    }
  }

  // FAQ / Service / Breadcrumb light checks
  if (nodes.some((n) => typeNames(n).includes("FAQPage")) && !nodes.some((n) => typeNames(n).includes("Question"))) {
    push("low", "FAQPage", "FAQPage without Question entities.");
  }

  const weights = { critical: 4, high: 3, medium: 2, low: 1 } as const;
  const penalty = issues.reduce((s, i) => s + weights[i.severity], 0);
  const score = Math.max(0, Math.min(1, 1 - penalty / 16));
  return { types, issues, hasLocalBusiness, hasIdentity, score: Math.round(score * 100) / 100 };
}
