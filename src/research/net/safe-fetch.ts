/**
 * SSRF-safe HTTP fetching.
 *
 * - Only http/https, only ports 80/443 (plus explicit allow list).
 * - DNS is resolved first; every A/AAAA record is checked against private ranges.
 * - The connection is made to the validated IP while Host/SNI keep the original name,
 *   which defeats DNS rebinding between check and connect.
 * - Redirects are followed manually, each hop re-validated (max hops).
 * - Bounded timeout and response size.
 */

import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import ipaddr from "ipaddr.js";

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  headers?: Record<string, string>;
  method?: "GET" | "HEAD";
  /** Allow additional ports (still IP-checked). Default blocks everything but 80/443. */
  allowedPorts?: number[];
}

export interface SafeFetchResult {
  url: string;
  finalUrl: string;
  status: number;
  headers: Record<string, string | string[]>;
  body: string;
  bytes: number;
  redirects: string[];
  elapsedMs: number;
}

export class BlockedUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedUrlError";
  }
}

const DEFAULT_UA = "OltrianAuditBot/1.0 (+business audit; polite; contact: audit@oltrian.com)";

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

/** Exposed for tests only. */
export const isPublicIpForTest = isPublicIp;

function isBlockedHostname(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  // metadata endpoints
  if (h === "metadata.google.internal" || h === "instance-data" || h === "metadata") return true;
  return false;
}

function bareHost(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
}

/** Parse + validate a URL; throws BlockedUrlError for anything not allowed. */
export function validateTargetUrl(raw: string, allowedPorts: number[] = []): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new BlockedUrlError(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new BlockedUrlError(`Only http/https allowed, got ${url.protocol}`);
  }
  if (url.username || url.password) throw new BlockedUrlError("URLs with credentials are not allowed");
  if (isBlockedHostname(url.hostname)) throw new BlockedUrlError(`Blocked hostname: ${url.hostname}`);
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  const ok = [80, 443, ...allowedPorts].includes(port);
  if (!ok) throw new BlockedUrlError(`Blocked port: ${port}`);
  // literal IP?
  const host = bareHost(url.hostname);
  if (net.isIP(host) && !isPublicIp(host)) {
    throw new BlockedUrlError(`Blocked IP literal: ${host}`);
  }
  return url;
}

/** Resolve and validate; returns one validated IP to connect to. */
export async function resolveSafe(url: URL): Promise<string> {
  const host = bareHost(url.hostname);
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw new BlockedUrlError(`Blocked IP: ${host}`);
    return host;
  }
  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new BlockedUrlError(`DNS resolution failed for ${host}`);
  for (const r of records) {
    if (!isPublicIp(r.address)) {
      throw new BlockedUrlError(`${host} resolves to non-public address ${r.address}`);
    }
  }
  return records[0].address;
}

function requestOnce(
  url: URL,
  ip: string,
  opts: SafeFetchOptions,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  const isHttps = url.protocol === "https:";
  const lib = isHttps ? https : http;
  const timeout = opts.timeoutMs ?? 20_000;
  const maxBytes = opts.maxBytes ?? 3_000_000;
  const port = url.port ? Number(url.port) : isHttps ? 443 : 80;

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port,
        path: url.pathname + url.search,
        method: opts.method ?? "GET",
        servername: isHttps ? url.hostname : undefined,
        headers: {
          "user-agent": opts.userAgent ?? DEFAULT_UA,
          accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "accept-language": "en;q=0.9,nl;q=0.8",
          ...(opts.headers ?? {}),
        },
        // Connect to the validated IP, but keep Host header + SNI as the real name.
        lookup: (_host, lookupOpts, cb) => {
          const family = net.isIP(ip) === 6 ? 6 : 4;
          if ((lookupOpts as { all?: boolean }).all) {
            (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: ip, family }]);
          } else {
            (cb as unknown as (e: null, a: string, f: number) => void)(null, ip, family);
          }
        },
        timeout,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        let overflow = false;
        res.on("data", (c: Buffer) => {
          total += c.length;
          if (total > maxBytes) {
            overflow = true;
            req.destroy(new Error(`Response exceeds ${maxBytes} bytes`));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          if (overflow) return reject(new Error(`Response exceeds ${maxBytes} bytes`));
          resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error(`Timed out after ${timeout}ms`)));
    req.on("error", reject);
    req.end();
  });
}

/** Fetch a URL after SSRF validation, following redirects manually and re-validating each hop. */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const started = Date.now();
  const maxRedirects = opts.maxRedirects ?? 5;
  const redirects: string[] = [];
  let url = validateTargetUrl(rawUrl, opts.allowedPorts);
  let last: { status: number; headers: http.IncomingHttpHeaders; body: Buffer } | null = null;

  for (let hop = 0; hop < maxRedirects; hop++) {
    const ip = await resolveSafe(url);
    last = await requestOnce(url, ip, opts);
    const location = last.headers.location;
    if (last.status >= 300 && last.status < 400 && location) {
      const next = new URL(location, url).toString();
      redirects.push(next);
      url = validateTargetUrl(next, opts.allowedPorts);
      continue;
    }
    break;
  }
  if (!last) throw new Error("No response");
  if (last.status >= 300 && last.status < 400 && last.headers.location) {
    throw new Error(`Too many redirects (>${maxRedirects})`);
  }
  const headers: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(last.headers)) if (v !== undefined) headers[k] = v;
  return {
    url: rawUrl,
    finalUrl: url.toString(),
    status: last.status,
    headers,
    body: last.body.toString("utf8"),
    bytes: last.body.length,
    redirects,
    elapsedMs: Date.now() - started,
  };
}
