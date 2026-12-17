/**
 * ECB reference exchange rates - free, no key, official European Central Bank data.
 * Used ONLY when the operator explicitly asks to convert; amounts in one audit are
 * always kept in the audit currency and never silently converted.
 *
 * Source: https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml
 */

import type { SafeFetchResult } from "../net/safe-fetch";

export interface EcbRates {
  date: string;
  /** Units of currency per 1 EUR. */
  rates: Record<string, number>;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: "€", USD: "$", GBP: "£", AUD: "A$", CAD: "C$", CHF: "CHF", SEK: "kr", NOK: "kr", DKK: "kr", PLN: "zł",
  INR: "₹", BRL: "R$", MXN: "MX$", ZAR: "R", JPY: "¥", AED: "AED", SGD: "S$", NZD: "NZ$",
};

/** Parse the ECB daily XML (kept as a pure function so it is testable offline). */
export function parseEcbXml(xml: string): EcbRates {
  const date = xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1] ?? "unknown";
  const rates: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) {
    rates[m[1]] = Number(m[2]);
  }
  return { date, rates };
}

export async function fetchEcbRates(fetcher: (url: string) => Promise<SafeFetchResult>): Promise<EcbRates> {
  const res = await fetcher("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml");
  if (res.status !== 200) throw new Error(`ECB rates: HTTP ${res.status}`);
  return parseEcbXml(res.body);
}

/**
 * Convert an amount between currencies using ECB reference rates.
 * Explicit, never automatic: callers must have shown the user the conversion.
 */
export function convert(amount: number, from: string, to: string, rates: EcbRates): number {
  const f = rates.rates[from];
  const t = rates.rates[to];
  if (!f || !t) throw new Error(`No ECB rate for ${!f ? from : to}`);
  return Math.round(((amount / f) * t) * 100) / 100;
}
