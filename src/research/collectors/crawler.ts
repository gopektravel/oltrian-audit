/**
 * Bounded website crawler.
 *
 * Politeness and safety: robots.txt honoured, small concurrency, per-page timeout,
 * same-site by default, page budget, no form submission, no state-changing methods.
 * Rendering: static fetch first; if RESEARCH_RENDER and a Playwright browser is
 * available, pages are rendered for JavaScript-heavy sites (one shared browser).
 */

import robotsParser from "robots-parser";
import { safeFetch, type SafeFetchResult } from "../net/safe-fetch";
import { extractPage, type ExtractedPage } from "../extract/html";

export interface CrawlOptions {
  maxPages?: number;
  concurrency?: number;
  timeoutMs?: number;
  maxBytes?: number;
  userAgent?: string;
  /** Render pages with a headless browser (requires playwright). */
  render?: boolean;
  screenshotDir?: string;
  onPage?: (page: CrawledPage) => Promise<void> | void;
  log?: (msg: string) => void;
}

export interface CrawledPage {
  url: string;
  status: number;
  loadMs: number;
  bytes: number;
  extracted: ExtractedPage;
  rendered: boolean;
  screenshotPath?: string;
  /** Rule-level WCAG violations from axe (homepage render only). */
  a11y?: { id: string; impact: string; help: string; nodes: number }[];
  error?: string;
}

export interface CrawlResult {
  startUrl: string;
  finalUrl: string;
  reachable: boolean;
  robots: { found: boolean; raw?: string; sitemapDirectives: string[]; disallows: string[]; aiCrawlerRules: Record<string, string[]> };
  sitemap: { found: boolean; url?: string; urlCount?: number };
  llmsTxt?: { found: boolean; url?: string; bytes?: number };
  pages: CrawledPage[];
  errors: string[];
  elapsedMs: number;
}

const AI_CRAWLERS = ["GPTBot", "ChatGPT-User", "ClaudeBot", "anthropic-ai", "PerplexityBot", "Google-Extended", "CCBot", "Bytespider", "OAI-SearchBot"];

/** Summarize AI-search visibility from robots rules and llms.txt. */
export function summarizeAiVisibility(robotsRaw: string | undefined, llmsTxtFound: boolean): {
  llmsTxt: boolean;
  aiCrawlersAllowed: string[];
  aiCrawlersBlocked: string[];
  verdict: "open" | "partly-blocked" | "blocked" | "unknown";
} {
  const allowed: string[] = [];
  const blocked: string[] = [];
  if (!robotsRaw) {
    return { llmsTxt: llmsTxtFound, aiCrawlersAllowed: AI_CRAWLERS, aiCrawlersBlocked: [], verdict: "open" };
  }
  for (const bot of AI_CRAWLERS) {
    const blocks = robotsRaw.split(/\n\s*\n/).filter((b) => new RegExp(`user-agent:\\s*${bot}`, "i").test(b));
    if (!blocks.length) {
      allowed.push(bot);
      continue;
    }
    const disallowedAll = blocks.some((b) => /^\s*disallow:\s*\/\s*$/im.test(b));
    if (disallowedAll) blocked.push(bot);
    else allowed.push(bot);
  }
  const verdict = blocked.length === 0 ? "open" : blocked.length === AI_CRAWLERS.length ? "blocked" : "partly-blocked";
  return { llmsTxt: llmsTxtFound, aiCrawlersAllowed: allowed, aiCrawlersBlocked: blocked, verdict };
}

/** Discover and fetch sitemap URLs (bounded). */
export async function discoverSitemap(
  origin: string,
  robotsRaw: string | undefined,
  opts: { timeoutMs?: number; maxBytes?: number } = {},
): Promise<{ found: boolean; url?: string; urlCount?: number; urls: string[] }> {
  const candidates = [
    ...(robotsRaw ? [...robotsRaw.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]) : []),
    new URL("/sitemap.xml", origin).toString(),
  ];
  for (const candidate of [...new Set(candidates)].slice(0, 3)) {
    try {
      const res = await safeFetch(candidate, { timeoutMs: opts.timeoutMs ?? 15000, maxBytes: opts.maxBytes ?? 2_000_000 });
      if (res.status !== 200) continue;
      const urls = [...res.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].trim());
      if (urls.length) return { found: true, url: candidate, urlCount: urls.length, urls: urls.slice(0, 200) };
    } catch {
      /* try next */
    }
  }
  return { found: false, urls: [] };
}

function parseRobots(raw: string | undefined, userAgent: string) {
  if (!raw) return { sitemapDirectives: [] as string[], disallows: [] as string[], aiCrawlerRules: {} as Record<string, string[]> };
  const sitemapDirectives = [...raw.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]);
  const robots = robotsParser("http://placeholder/robots.txt", raw);
  const disallows = (raw.match(/^disallow:\s*(\S.*)$/gim) ?? []).map((l) => l.replace(/^disallow:\s*/i, "").trim()).filter(Boolean);
  const aiCrawlerRules: Record<string, string[]> = {};
  for (const bot of AI_CRAWLERS) {
    const block = raw
      .split(/\n\s*\n/)
      .find((b) => new RegExp(`user-agent:\\s*${bot}`, "i").test(b));
    if (block) {
      aiCrawlerRules[bot] = (block.match(/^(allow|disallow):\s*(\S.*)$/gim) ?? []).map((l) => l.trim());
    }
  }
  void robots;
  return { sitemapDirectives, disallows, aiCrawlerRules };
}

export function isAllowed(robotsRaw: string | undefined, url: string, userAgent: string): boolean {
  if (!robotsRaw) return true;
  const robots = robotsParser("http://placeholder/robots.txt", robotsRaw);
  const allowed = robots.isAllowed(url, userAgent);
  return allowed !== false;
}

/** Normalize for dedupe: lower host, strip hash, trailing slash, tracking params. */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "ref"]) u.searchParams.delete(p);
    let path = u.pathname.replace(/\/+$/, "") || "/";
    if (/\.(pdf|zip|png|jpe?g|gif|svg|webp|ico|mp4|mp3|woff2?|ttf|eot|css|js|json|xml|txt|rss|atom)$/i.test(path)) return null;
    return `${u.protocol}//${u.hostname}${u.port ? ":" + u.port : ""}${path}${u.search}`;
  } catch {
    return null;
  }
}

/** Rendered page capture with a shared browser; loaded lazily so non-rendering runs never import it. */
async function openRenderer(opts: { headless: boolean; screenshotDir?: string }) {
  const { chromium } = await import("playwright");
  const { guardBrowserContext } = await import("../net/browser-guard");
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  const browser = await chromium.launch({ headless: opts.headless, args: ["--disable-dev-shm-usage", "--no-sandbox"] });
  return {
    browser,
    async capture(url: string, timeoutMs: number, screenshotPath?: string, tracePath?: string) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, userAgent: "OltrianAuditBot/1.0" });
      const guard = await guardBrowserContext(context);
      if (tracePath) await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
      const page = await context.newPage();
      const started = Date.now();
      try {
        const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
        await page.waitForTimeout(800);
        const html = await page.content();
        if (screenshotPath) {
          await page.screenshot({ path: screenshotPath, fullPage: false });
        }
        // Rule-level WCAG findings (Lighthouse only gives a score).
        const a11y = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze()
          .then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact ?? "minor", help: v.help, nodes: v.nodes.length })))
          .catch(() => [] as { id: string; impact: string; help: string; nodes: number }[]);
        if (tracePath) await context.tracing.stop({ path: tracePath });
        return { status: response?.status() ?? 0, html, loadMs: Date.now() - started, blockedRequests: guard.blocked, a11y };
      } finally {
        await context.close();
      }
    },
    async close() {
      await browser.close();
    },
  };
}

/** Crawl one website with all safeguards. */
export async function crawlWebsite(startUrl: string, opts: CrawlOptions = {}): Promise<CrawlResult> {
  const started = Date.now();
  const maxPages = opts.maxPages ?? 8;
  const concurrency = Math.max(1, Math.min(4, opts.concurrency ?? 3));
  const timeoutMs = opts.timeoutMs ?? 25_000;
  const maxBytes = opts.maxBytes ?? 3_000_000;
  const ua = opts.userAgent ?? "OltrianAuditBot/1.0";
  const errors: string[] = [];

  const start = new URL(startUrl.startsWith("http") ? startUrl : `https://${startUrl}`);
  const origin = start.origin;

  // robots.txt first
  let robotsRaw: string | undefined;
  let robotsStatus = 0;
  try {
    const r = await safeFetch(new URL("/robots.txt", origin).toString(), { timeoutMs: 10_000, maxBytes: 200_000, userAgent: ua });
    robotsStatus = r.status;
    if (r.status === 200) robotsRaw = r.body;
  } catch (e) {
    errors.push(`robots.txt: ${(e as Error).message}`);
  }
  const robots = { found: robotsStatus === 200, raw: robotsRaw, ...parseRobots(robotsRaw, ua) };

  const sitemap = await discoverSitemap(origin, robotsRaw, { timeoutMs });

  // llms.txt: the AI-discovery convention (https://llmstxt.org). Absence is not an error.
  let llmsTxt: CrawlResult["llmsTxt"];
  try {
    const res = await safeFetch(new URL("/llms.txt", origin).toString(), { timeoutMs: 10_000, maxBytes: 200_000, userAgent: ua });
    if (res.status === 200 && !String(res.headers["content-type"] ?? "").includes("html")) {
      llmsTxt = { found: true, url: res.finalUrl, bytes: res.bytes };
    } else {
      llmsTxt = { found: false };
    }
  } catch {
    llmsTxt = { found: false };
  }

  // queue: start page first, then sitemap pages are only used to fill remaining budget
  const queue: { url: string; depth: number }[] = [{ url: normalizeUrl(start.toString()) ?? start.toString(), depth: 0 }];
  const seen = new Set<string>(queue.map((q) => q.url));
  const pages: CrawledPage[] = [];

  const renderer =
    opts.render && process.env.RESEARCH_RENDER !== "false"
      ? await openRenderer({ headless: process.env.RESEARCH_HEADLESS !== "false", screenshotDir: opts.screenshotDir }).catch((e) => {
          errors.push(`renderer unavailable: ${(e as Error).message}`);
          return null;
        })
      : null;

  let inFlight = 0;
  async function worker() {
    for (;;) {
      const job = queue.shift();
      if (!job) return;
      // Reserve the slot before the awaits below: checking `pages.length` only
      // after fetching let several workers overrun the page budget together.
      if (pages.length + inFlight >= maxPages) return;
      inFlight++;
      try {
        if (!isAllowed(robotsRaw, job.url, ua)) {
          opts.log?.(`disallowed by robots: ${job.url}`);
          continue;
        }
        let res: SafeFetchResult | null = null;
        let rendered = false;
        let html = "";
        let status = 0;
        let loadMs = 0;
        let bytes = 0;
        let screenshotPath: string | undefined;
        let a11y: CrawledPage["a11y"];
        try {
          res = await safeFetch(job.url, { timeoutMs, maxBytes, userAgent: ua });
          status = res.status;
          html = res.body;
          loadMs = res.elapsedMs;
          bytes = res.bytes;
        } catch (e) {
          errors.push(`${job.url}: ${(e as Error).message}`);
          pages.push({
            url: job.url, status: 0, loadMs: 0, bytes: 0, rendered: false,
            extracted: extractPage({ url: job.url, status: 0, html: "" }),
            error: (e as Error).message,
          });
          continue;
        }
        const isHtml = String(res.headers["content-type"] ?? "").includes("html") || html.trim().startsWith("<");
        if (!isHtml) continue;

        // Render when enabled and the page looks JS-dependent OR it is the first page.
        const jsHeavy = html.length < 6000 || !/<\/body>/i.test(html);
        if (renderer && (job.depth === 0 || jsHeavy)) {
          try {
            const shotIndex = pages.length;
            screenshotPath = opts.screenshotDir ? `${opts.screenshotDir}/page-${shotIndex}.png` : undefined;
            const r = await renderer.capture(job.url, timeoutMs, screenshotPath);
            // Only trust rendered HTML for the same URL we fetched safely (no cross-origin swap).
            if (r.html && r.html.length > html.length * 0.8 && r.blockedRequests.length === 0) {
              html = r.html;
              status = r.status || status;
              rendered = true;
              loadMs = r.loadMs;
              a11y = r.a11y;
            } else if (r.blockedRequests.length > 0) {
              errors.push(`render ${job.url}: ${r.blockedRequests.length} request(s) blocked by SSRF guard; kept static HTML`);
            }
          } catch (e) {
            errors.push(`render ${job.url}: ${(e as Error).message}`);
          }
        }

        const extracted = extractPage({ url: job.url, status, html, headers: res.headers });
        const page: CrawledPage = { url: job.url, status, loadMs, bytes, extracted, rendered, screenshotPath, a11y };
        pages.push(page);
        await opts.onPage?.(page);

        // enqueue internal links (same site, bounded depth/budget)
        for (const link of extracted.links.internal) {
          const norm = normalizeUrl(link);
          if (!norm || seen.has(norm)) continue;
          if (new URL(norm).origin !== origin) continue;
          seen.add(norm);
          queue.push({ url: norm, depth: job.depth + 1 });
        }
        if (job.depth === 0 && sitemap.found) {
          for (const s of sitemap.urls.slice(0, maxPages * 2)) {
            const norm = normalizeUrl(s);
            if (!norm || seen.has(norm) || new URL(norm).origin !== origin) continue;
            seen.add(norm);
            queue.push({ url: norm, depth: 1 });
          }
        }
      } finally {
        inFlight--;
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  } finally {
    await renderer?.close();
  }

  const reachable = pages.some((p) => p.status >= 200 && p.status < 400);
  return {
    startUrl,
    finalUrl: pages[0]?.url ?? startUrl,
    reachable,
    robots,
    sitemap: { found: sitemap.found, url: sitemap.url, urlCount: sitemap.urlCount },
    llmsTxt,
    pages,
    errors,
    elapsedMs: Date.now() - started,
  };
}
