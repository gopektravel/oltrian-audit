/**
 * HTML extraction: turns raw page HTML (+ headers) into structured, evidence-ready data.
 * Pure functions over cheerio - deterministic, unit-testable, no network.
 */

import * as cheerio from "cheerio";

export interface ExtractedPage {
  url: string;
  status: number;
  title?: string;
  description?: string;
  canonical?: string;
  h1: string[];
  headings: { level: number; text: string }[];
  wordCount: number;
  lang?: string;
  viewport?: string;
  favicon?: string;
  openGraph: Record<string, string>;
  twitterCard: Record<string, string>;
  jsonLd: { types: string[]; errors: string[]; raw: unknown[] };
  images: { total: number; missingAlt: number; srcs: string[] };
  links: { internal: string[]; external: string[]; mailto: string[]; tel: string[] };
  forms: { count: number; hasContactForm: boolean; hasBooking: boolean; hasNewsletter: boolean; actions: string[] };
  scripts: string[];
  stylesheets: string[];
  technologies: { name: string; category: string; confidence: "verified" | "inferred" }[];
  analytics: string[];
  tracking: string[];
  socialLinks: string[];
  contactPoints: { kind: string; value: string }[];
  textContent: string;
  metaGenerator?: string;
}

const SOCIAL_HOSTS: Record<string, string> = {
  "facebook.com": "Facebook",
  "instagram.com": "Instagram",
  "linkedin.com": "LinkedIn",
  "twitter.com": "X",
  "x.com": "X",
  "tiktok.com": "TikTok",
  "youtube.com": "YouTube",
  "pinterest.com": "Pinterest",
  "wa.me": "WhatsApp",
  "whatsapp.com": "WhatsApp",
};

const PHONE_RE = /(?:\+|00)\d[\d\s().-]{6,16}\d/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function hostOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function detectTech(html: string, headers: Record<string, string>): { technologies: ExtractedPage["technologies"]; analytics: string[]; tracking: string[] } {
  const technologies: ExtractedPage["technologies"] = [];
  const analytics: string[] = [];
  const tracking: string[] = [];
  const add = (name: string, category: string, confidence: "verified" | "inferred" = "inferred") => technologies.push({ name, category, confidence });
  const h = html.toLowerCase();
  const server = (headers["server"] ?? "").toLowerCase();
  const powered = (headers["x-powered-by"] ?? "").toLowerCase();

  if (h.includes("_next/static") || h.includes("__next_data__")) add("Next.js", "framework", "verified");
  if (h.includes("_nuxt/")) add("Nuxt", "framework", "verified");
  if (h.includes("wp-content") || h.includes("wp-json")) add("WordPress", "cms", "verified");
  if (h.includes("cdn.shopify.com") || h.includes("shopify")) add("Shopify", "ecommerce", "verified");
  if (h.includes("woocommerce")) add("WooCommerce", "ecommerce", "verified");
  if (h.includes("wix.com") || h.includes("wixstatic")) add("Wix", "website builder", "verified");
  if (h.includes("squarespace")) add("Squarespace", "website builder", "verified");
  if (h.includes("webflow")) add("Webflow", "website builder", "inferred");
  if (h.includes("hubspot")) add("HubSpot", "crm/marketing", "inferred");
  if (h.includes("calendly")) add("Calendly", "booking", "verified");
  if (h.includes("intercom")) add("Intercom", "chat", "verified");
  if (h.includes("crisp.chat")) add("Crisp", "chat", "verified");
  if (h.includes("tawk.to")) add("Tawk.to", "chat", "verified");
  if (h.includes("drift.com") || h.includes("driftt.com")) add("Drift", "chat", "inferred");
  if (h.includes("mailchimp")) add("Mailchimp", "email marketing", "inferred");
  if (h.includes("klaviyo")) add("Klaviyo", "email marketing", "inferred");
  if (h.includes("stripe")) add("Stripe", "payments", "inferred");
  if (h.includes("mollie")) add("Mollie", "payments", "inferred");
  if (h.includes("cloudflare") || server.includes("cloudflare")) add("Cloudflare", "cdn", "inferred");
  if (powered) add(powered.split(",")[0].trim(), "server", "verified");
  if (server && !server.includes("cloudflare")) add(server.split("/")[0], "web server", "verified");

  if (h.includes("googletagmanager") || h.includes("gtag/js")) {
    analytics.push(h.includes("gtag/js") ? "Google Analytics (gtag)" : "Google Tag Manager");
  }
  if (/ga\(/.test(html) || h.includes("google-analytics.com")) analytics.push("Google Analytics (Universal)");
  if (h.includes("plausible.io")) analytics.push("Plausible");
  if (h.includes("matomo") || h.includes("piwik")) analytics.push("Matomo");
  if (h.includes("clarity.ms")) analytics.push("Microsoft Clarity");
  if (h.includes("hotjar")) analytics.push("Hotjar");
  if (h.includes("fbq(") || h.includes("connect.facebook.net")) tracking.push("Meta Pixel");
  if (h.includes("_linkedin_partner_id") || h.includes("snap.licdn.com")) tracking.push("LinkedIn Insight");
  if (h.includes("googlesyndication") || h.includes("adsbygoogle")) tracking.push("Google Ads");
  if (h.includes("tiktok.com/embed") || h.includes("analytics.tiktok.com")) tracking.push("TikTok Pixel");

  return { technologies: dedupeBy(technologies, (t) => t.name), analytics: [...new Set(analytics)], tracking: [...new Set(tracking)] };
}

function dedupeBy<T>(arr: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return arr.filter((t) => {
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function collectMeta($: cheerio.CheerioAPI, prefix: string, attr: "property" | "name"): Record<string, string> {
  const out: Record<string, string> = {};
  $(`meta[${attr}^="${prefix}"]`).each((_, el) => {
    const key = ($(el).attr(attr) ?? "").slice(prefix.length);
    const value = $(el).attr("content");
    if (key && value !== undefined) out[key] = value;
  });
  return out;
}

export function extractPage(opts: {
  url: string;
  status: number;
  html: string;
  headers?: Record<string, string | string[]>;
}): ExtractedPage {
  const $ = cheerio.load(opts.html);
  const base = new URL(opts.url);
  const header = (name: string): string => {
    const v = opts.headers?.[name];
    return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
  };
  const headersFlat: Record<string, string> = {
    server: header("server"),
    "x-powered-by": header("x-powered-by"),
    "content-type": header("content-type"),
  };

  const text = (sel: string): string | undefined => {
    const t = $(sel).first().text().trim().replace(/\s+/g, " ");
    return t || undefined;
  };

  const h1 = $("h1").map((_, el) => $(el).text().trim().replace(/\s+/g, " ")).get().filter(Boolean);
  const headings = $("h1,h2,h3,h4,h5,h6")
    .map((_, el) => ({ level: Number(el.tagName.slice(1)), text: $(el).text().trim().replace(/\s+/g, " ") }))
    .get()
    .filter((h) => h.text);

  const bodyText = $("body").clone().find("script,style,noscript,svg").remove().end().text().replace(/\s+/g, " ").trim();
  const wordCount = bodyText ? bodyText.split(" ").length : 0;

  const jsonLd: ExtractedPage["jsonLd"] = { types: [], errors: [], raw: [] };
  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text();
    try {
      const parsed = JSON.parse(raw);
      jsonLd.raw.push(parsed);
      const collect = (node: unknown) => {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(collect);
        const o = node as Record<string, unknown>;
        if (typeof o["@type"] === "string") jsonLd.types.push(o["@type"]);
        else if (Array.isArray(o["@type"])) jsonLd.types.push(...(o["@type"] as string[]));
        if (o["@graph"]) collect(o["@graph"]);
      };
      collect(parsed);
    } catch (e) {
      jsonLd.errors.push((e as Error).message.slice(0, 120));
    }
  });

  const images = $("img");
  const imgSrcs = images.map((_, el) => $(el).attr("src") ?? $(el).attr("data-src") ?? "").get().filter(Boolean);
  const missingAlt = images.filter((_, el) => !$(el).attr("alt")?.trim()).length;

  const internal: string[] = [];
  const external: string[] = [];
  const mailto: string[] = [];
  const tel: string[] = [];
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")!.trim();
    if (href.startsWith("mailto:")) return void mailto.push(href.slice(7).split("?")[0]);
    if (href.startsWith("tel:")) return void tel.push(href.slice(4));
    try {
      const u = new URL(href, base);
      if (u.protocol !== "http:" && u.protocol !== "https:") return;
      u.hash = "";
      if (u.hostname.replace(/^www\./, "") === base.hostname.replace(/^www\./, "")) internal.push(u.toString());
      else external.push(u.toString());
    } catch {
      /* ignore malformed */
    }
  });

  const forms = $("form");
  const formActions = forms.map((_, el) => $(el).attr("action") ?? "").get();
  const formText = forms.text().toLowerCase() + " " + formActions.join(" ").toLowerCase();
  const hasContactForm = forms.length > 0 && /contact|message|enquiry|inquiry|email|name/.test(formText + $("form input[type=email]").length);
  const hasBooking = /book|appointment|reserv|calendly|afspraak/.test((formText + opts.html.slice(0, 200000).toLowerCase()).slice(0, 400000));
  const hasNewsletter = forms.filter((_, el) => /newsletter|subscribe/i.test($(el).text() + ($(el).attr("action") ?? ""))).length > 0;

  const scripts = $("script[src]").map((_, el) => $(el).attr("src")!).get();
  const stylesheets = $('link[rel="stylesheet"]').map((_, el) => $(el).attr("href")!).get();

  const socialLinks = [...external].filter((u) => Object.keys(SOCIAL_HOSTS).some((h) => hostOf(u)?.endsWith(h)));

  const phones = [...new Set([...tel, ...(opts.html.match(PHONE_RE) ?? [])].map((p) => p.replace(/[^\d+]/g, "")).filter((p) => p.replace(/\D/g, "").length >= 8))].slice(0, 6);
  const emails = [...new Set([...mailto, ...(opts.html.match(EMAIL_RE) ?? [])].map((e) => e.toLowerCase()))].slice(0, 6);
  const contactPoints = [
    ...emails.map((e) => ({ kind: "email", value: e })),
    ...phones.map((p) => ({ kind: "phone", value: p })),
    ...(hasContactForm ? [{ kind: "form", value: "contact form" }] : []),
    ...(hasBooking ? [{ kind: "booking", value: "booking" }] : []),
    ...socialLinks.slice(0, 8).map((s) => ({ kind: "social", value: s })),
  ];

  const tech = detectTech(opts.html, headersFlat);

  return {
    url: opts.url,
    status: opts.status,
    title: text("title"),
    description: $('meta[name="description"]').attr("content")?.trim() || undefined,
    canonical: $('link[rel="canonical"]').attr("href"),
    h1,
    headings,
    wordCount,
    lang: $("html").attr("lang") ?? undefined,
    viewport: $('meta[name="viewport"]').attr("content") ?? undefined,
    favicon: $('link[rel~="icon"]').attr("href") ?? undefined,
    openGraph: collectMeta($, "og:", "property"),
    twitterCard: collectMeta($, "twitter:", "name"),
    jsonLd,
    images: { total: images.length, missingAlt, srcs: imgSrcs.slice(0, 50) },
    links: {
      internal: [...new Set(internal)],
      external: [...new Set(external)],
      mailto: [...new Set(mailto)],
      tel: [...new Set(tel)],
    },
    forms: { count: forms.length, hasContactForm, hasBooking, hasNewsletter, actions: formActions },
    scripts,
    stylesheets,
    technologies: tech.technologies,
    analytics: tech.analytics,
    tracking: tech.tracking,
    socialLinks: [...new Set(socialLinks)],
    contactPoints,
    textContent: bodyText.slice(0, 20000),
    metaGenerator: $('meta[name="generator"]').attr("content"),
  };
}
