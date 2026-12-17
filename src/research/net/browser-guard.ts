/**
 * SSRF guard for the rendered (Playwright) browser.
 *
 * The browser can be pointed at any customer URL and will also load subresources,
 * so every request it makes is checked: DNS is resolved, all addresses must be public,
 * and the request is aborted otherwise. Redirects are re-checked because each hop is a
 * new request. Only http/https are allowed.
 */

import dns from "node:dns/promises";
import net from "node:net";
import ipaddr from "ipaddr.js";
import type { BrowserContext, Route } from "playwright";

function isPublicIp(ip: string): boolean {
  try {
    let addr = ipaddr.parse(ip);
    if (addr.kind() === "ipv6" && (addr as ipaddr.IPv6).isIPv4MappedAddress()) {
      addr = (addr as ipaddr.IPv6).toIPv4Address();
    }
    const range = addr.range();
    return !["private", "loopback", "linkLocal", "uniqueLocal", "multicast", "unspecified", "broadcast", "carrierGradeNat", "reserved", "ipv4Mapped"].includes(range);
  } catch {
    return false;
  }
}

const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal", "instance-data", "metadata"]);

export async function isRequestSafe(rawUrl: string): Promise<{ safe: boolean; reason?: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { safe: false, reason: "invalid URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { safe: false, reason: `blocked scheme ${url.protocol}` };
  // data:, blob:, about: are handled by the caller (allowed only for page-internal use, never navigation).
  const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
  const h = host.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(h) || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return { safe: false, reason: `blocked host ${h}` };
  if (net.isIP(host)) return isPublicIp(host) ? { safe: true } : { safe: false, reason: `blocked IP ${host}` };
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) return { safe: false, reason: `no DNS for ${host}` };
    const bad = records.find((r) => !isPublicIp(r.address));
    if (bad) return { safe: false, reason: `${host} resolves to ${bad.address}` };
    return { safe: true };
  } catch (e) {
    return { safe: false, reason: `DNS failed: ${(e as Error).message}` };
  }
}

/** Install the request guard on a browser context. Returns a stats object of aborted requests. */
export async function guardBrowserContext(context: BrowserContext): Promise<{ blocked: string[] }> {
  const blocked: string[] = [];
  await context.route("**/*", async (route: Route) => {
    const url = route.request().url();
    if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("about:")) {
      await route.continue();
      return;
    }
    const verdict = await isRequestSafe(url);
    if (!verdict.safe) {
      blocked.push(`${url} (${verdict.reason})`);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return { blocked };
}
