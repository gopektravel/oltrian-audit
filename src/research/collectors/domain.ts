/**
 * Domain and network intelligence - no API keys, no registration.
 *
 *  - DNS via Node's resolver, falling back to Google Public DNS over HTTPS
 *  - SPF/DMARC/DKIM hints (email deliverability signals)
 *  - RDAP (registration data) via rdap.org / IANA bootstrap
 *  - MX / A / AAAA / TXT records
 */

import dns from "node:dns/promises";

export interface DnsRecord {
  type: string;
  value: string;
}

export interface DomainIntel {
  status: "done" | "failed";
  domain: string;
  records: DnsRecord[];
  emailAuth?: { spf?: string; dmarc?: string; hasMx: boolean; dkimHint?: string };
  registration?: { registrar?: string; created?: string; expires?: string; status?: string[]; nameservers?: string[] };
  error?: string;
}

async function resolveTxt(host: string): Promise<string[]> {
  try {
    const chunks = await bounded(dns.resolveTxt(host), 5_000, []);
    return chunks.map((c) => c.join(""));
  } catch {
    return [];
  }
}

/** A DNS lookup can hang on a broken resolver; the stage must never wait on it. */
async function bounded<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise.catch(() => fallback), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAny<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await bounded(fn(), 5_000, fallback);
  } catch {
    return fallback;
  }
}

/** Google Public DNS over HTTPS for nameservers that block the VPS. */
async function dohTxt(name: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  try {
    const res = await fetchImpl(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=TXT`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { Answer?: { data?: string }[] };
    return (data.Answer ?? []).map((a) => (a.data ?? "").replace(/^"|"$/g, "").replace(/" "/g, ""));
  } catch {
    return [];
  }
}

/** RDAP: free public registration data. Uses rdap.org (IANA bootstrap). */
export async function rdapLookup(domain: string, fetchImpl: typeof fetch = fetch): Promise<DomainIntel["registration"]> {
  try {
    const res = await fetchImpl(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json" }, signal: AbortSignal.timeout(15_000), redirect: "follow" });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      events?: { eventAction?: string; eventDate?: string }[];
      entities?: { roles?: string[]; vcardArray?: unknown[] }[];
      status?: string[];
      nameservers?: { ldhName?: string }[];
    };
    const ev = (action: string) => data.events?.find((e) => e.eventAction === action)?.eventDate;
    const registrar = data.entities?.find((e) => e.roles?.includes("registrar"));
    let registrarName: string | undefined;
    const vcard = registrar?.vcardArray?.[1];
    if (Array.isArray(vcard)) {
      const fn = vcard.find((x) => Array.isArray(x) && x[0] === "fn") as unknown[] | undefined;
      if (fn) registrarName = String(fn[3] ?? "");
    }
    return {
      registrar: registrarName,
      created: ev("registration"),
      expires: ev("expiration"),
      status: data.status,
      nameservers: data.nameservers?.map((n) => n.ldhName).filter(Boolean) as string[] | undefined,
    };
  } catch {
    return undefined;
  }
}

/** Full domain intelligence for a website hostname. */
export async function domainIntel(url: string, opts: { fetchImpl?: typeof fetch } = {}): Promise<DomainIntel> {
  let domain: string;
  try {
    domain = new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return { status: "failed", domain: url, records: [], error: "invalid URL" };
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(domain) || domain === "localhost") return { status: "failed", domain, records: [], error: "not a domain name" };
  try {
    const records: DnsRecord[] = [];
    const [a, aaaa, mx, txt] = await Promise.all([
      resolveAny(() => dns.resolve4(domain), [] as string[]),
      resolveAny(() => dns.resolve6(domain), [] as string[]),
      resolveAny(() => dns.resolveMx(domain), [] as { exchange: string; priority: number }[]),
      resolveTxt(domain),
    ]);
    for (const ip of a) records.push({ type: "A", value: ip });
    for (const ip of aaaa) records.push({ type: "AAAA", value: ip });
    for (const m of mx) records.push({ type: "MX", value: `${m.priority} ${m.exchange}` });
    for (const t of txt) records.push({ type: "TXT", value: t });

    let dmarcTxt = await resolveTxt(`_dmarc.${domain}`);
    if (!dmarcTxt.length) dmarcTxt = await dohTxt(`_dmarc.${domain}`, opts.fetchImpl);
    const spf = txt.find((t) => t.toLowerCase().startsWith("v=spf1"));
    const dmarc = dmarcTxt.find((t) => t.toLowerCase().startsWith("v=dmarc1"));
    const dkimSelectors = ["default", "google", "selector1", "selector2", "dkim", "mail", "s1", "k1"];
    let dkimHint: string | undefined;
    for (const sel of dkimSelectors) {
      const t = await resolveTxt(`${sel}._domainkey.${domain}`);
      if (t.length) {
        dkimHint = sel;
        break;
      }
    }
    const ns = await resolveAny(() => dns.resolveNs(domain), [] as string[]);
    for (const n of ns) records.push({ type: "NS", value: n });

    const registration = await rdapLookup(domain, opts.fetchImpl);
    return {
      status: "done",
      domain,
      records,
      emailAuth: { spf, dmarc, hasMx: mx.length > 0, dkimHint },
      registration,
    };
  } catch (e) {
    return { status: "failed", domain, records: [], error: (e as Error).message };
  }
}
