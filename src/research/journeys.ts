/**
 * Customer-journey testing: a bounded, non-destructive Playwright walk of the
 * journeys a real customer would attempt on the business's own website.
 *
 * Safety rules (non-negotiable):
 *  - GET navigations and clicks only: no forms are submitted, no messages sent,
 *    no accounts created, no appointments booked, no orders placed.
 *  - Same-site only, through the SSRF browser guard, with a hard time and step budget.
 *  - Every observation is recorded with the URL where it happened, so findings
 *    are evidence, not opinion.
 */

import type { Browser, BrowserContext, Page } from "playwright";

export interface JourneyStep {
  label: string;
  action: "goto" | "click";
  url?: string;
  selector?: string;
  /** Keywords any element text/href must contain for this step to count as reached. */
  find?: string[];
}

export interface JourneySpec {
  id: string;
  intent: string;
  steps: JourneyStep[];
}

export interface JourneyObservation {
  step: string;
  url: string;
  outcome: "reached" | "not_found" | "dead_end" | "error";
  detail?: string;
  clicksToReach?: number;
  matchedText?: string;
}

export interface JourneyResult {
  id: string;
  intent: string;
  status: "done" | "skipped" | "failed";
  observations: JourneyObservation[];
  /** Total clicks/interactions needed before the goal was visible. */
  interactions: number;
  deadEnds: number;
  errors: string[];
  elapsedMs: number;
}

export interface JourneyOptions {
  startUrl: string;
  journeys: JourneySpec[];
  timeoutMs?: number;
  maxSteps?: number;
  screenshotDir?: string;
  log?: (m: string) => void;
}

/** Journey specs common to most local service businesses. */
export function defaultJourneys(): JourneySpec[] {
  return [
    { id: "emergency-contact", intent: "I have an emergency and need to reach someone now", steps: [{ label: "Find an emergency/urgent phone option", action: "goto", url: "/", find: ["emergency", "spoed", "urgent", "24/7", "24h", "call now", "bel nu"] }] },
    { id: "quote-request", intent: "I want a quotation", steps: [{ label: "Find a quote request path", action: "goto", url: "/", find: ["quote", "quotation", "estimate", "offerte", "prijsopgave", "request"] }] },
    { id: "pricing", intent: "I want to understand the pricing", steps: [{ label: "Find pricing information", action: "goto", url: "/", find: ["price", "pricing", "prijs", "tarie"] }] },
    { id: "booking", intent: "I want to book an appointment", steps: [{ label: "Find booking", action: "goto", url: "/", find: ["book", "appointment", "afspraak", "reserv", "plan"] }] },
    { id: "contact", intent: "I want to contact the business", steps: [{ label: "Find contact details", action: "goto", url: "/", find: ["contact", "email", "@", "phone", "telefoon", "bel "] }] },
    { id: "after-hours", intent: "I want help outside opening hours", steps: [{ label: "Find after-hours option", action: "goto", url: "/", find: ["after hours", "buiten kantooruren", "opening hours", "openingstijden", "weekend"] }] },
    { id: "service-area", intent: "I want to know whether they serve my area", steps: [{ label: "Find service area", action: "goto", url: "/", find: ["service area", "werkgebied", "regio", "areas we serve", "serving"] }] },
  ];
}

function sameSite(base: string, url: string): boolean {
  try {
    const a = new URL(base);
    const b = new URL(url);
    return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
}

/** Run one journey on an already-guarded page. Exported for testing with a fake page. */
export async function runJourneyOnPage(
  page: Pick<Page, "goto" | "evaluate" | "url">,
  spec: JourneySpec,
  opts: { startUrl: string; timeoutMs?: number; maxSteps?: number },
): Promise<JourneyResult> {
  const started = Date.now();
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const maxSteps = opts.maxSteps ?? 3;
  const observations: JourneyObservation[] = [];
  const errors: string[] = [];
  let interactions = 0;
  let deadEnds = 0;

  for (const step of spec.steps.slice(0, maxSteps)) {
    try {
      const target = step.action === "goto" ? new URL(step.url ?? "/", opts.startUrl).toString() : page.url();
      if (!sameSite(opts.startUrl, target)) {
        observations.push({ step: step.label, url: target, outcome: "error", detail: "cross-site step skipped" });
        continue;
      }
      if (step.action === "goto") await page.goto(target, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      if (step.action === "click" && step.selector) interactions++;
      const keywords = (step.find ?? []).map((k) => k.toLowerCase());
      const found = await page.evaluate(
        (kws: string[]) => {
          const els = Array.from(document.querySelectorAll<HTMLElement>("a, button, [role=button], input[type=submit], [onclick]"));
          for (const el of els) {
            const hay = `${el.textContent ?? ""} ${el.getAttribute("href") ?? ""} ${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""}`.toLowerCase().replace(/\s+/g, " ");
            const kw = kws.find((k) => hay.includes(k));
            if (kw) {
              const r = el.getBoundingClientRect();
              return { kw, text: (el.textContent ?? "").trim().slice(0, 80), visible: r.width > 0 && r.height > 0, href: el.getAttribute("href") ?? undefined };
            }
          }
          return null;
        },
        keywords,
      );
      if (found) {
        observations.push({ step: step.label, url: page.url(), outcome: "reached", matchedText: found.text, clicksToReach: interactions, detail: found.visible ? undefined : "matching element is hidden at this viewport" });
      } else {
        deadEnds++;
        observations.push({ step: step.label, url: page.url(), outcome: "not_found", clicksToReach: interactions });
      }
    } catch (e) {
      errors.push(`${step.label}: ${(e as Error).message.slice(0, 160)}`);
      observations.push({ step: step.label, url: opts.startUrl, outcome: "error", detail: (e as Error).message.slice(0, 160) });
    }
  }
  return {
    id: spec.id,
    intent: spec.intent,
    status: errors.length && !observations.some((o) => o.outcome === "reached") ? "failed" : "done",
    observations,
    interactions,
    deadEnds,
    errors,
    elapsedMs: Date.now() - started,
  };
}

/**
 * Run journeys in a real browser over the audited site (mobile viewport - most
 * customers arrive on a phone). Read-only against the target.
 */
export async function runCustomerJourneys(opts: JourneyOptions): Promise<JourneyResult[]> {
  const { chromium } = await import("playwright");
  const { guardBrowserContext } = await import("./net/browser-guard");
  let browser: Browser | null = null;
  let context: BrowserContext | null = null;
  const results: JourneyResult[] = [];
  try {
    browser = await chromium.launch({ headless: true, args: ["--disable-dev-shm-usage", "--no-sandbox"] });
    context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: "OltrianAuditBot/1.0", isMobile: true, hasTouch: true });
    await guardBrowserContext(context);
    for (const spec of opts.journeys) {
      const page = await context.newPage();
      try {
        opts.log?.(`journey ${spec.id}: ${spec.intent}`);
        await page.goto(opts.startUrl, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs ?? 20_000 }).catch(() => {});
        results.push(await runJourneyOnPage(page, spec, { startUrl: opts.startUrl, timeoutMs: opts.timeoutMs, maxSteps: opts.maxSteps }));
      } finally {
        await page.close();
      }
    }
  } finally {
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
  }
  return results;
}
