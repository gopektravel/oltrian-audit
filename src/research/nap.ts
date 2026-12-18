/**
 * NAP consistency (Name, Address, Phone) across the sources that describe the
 * business - Google Places, OpenStreetMap, the website itself.
 *
 * Inconsistent contact details are a common, costly local-SEO problem, and the
 * check is fully deterministic. Each field is compared independently and a
 * field is only reported when at least two sources actually provide it -
 * missing data is never treated as a mismatch.
 */

export interface NapSource {
  source: string;
  name?: string;
  address?: string;
  phone?: string;
}

export interface NapField {
  field: "name" | "address" | "phone";
  status: "consistent" | "inconsistent" | "single-source" | "missing";
  values: { source: string; value: string }[];
  note?: string;
}

export interface NapConsistency {
  fields: NapField[];
  score: number; // 0..1 - share of comparable fields that agree
  problems: string[];
}

/** Normalise a phone number to its national part (drop the country code, keep the last 9 digits). */
export function normalisePhone(raw: string): string {
  const plus = raw.trim().match(/^\+(\d+)/);
  const digits = raw.replace(/\D/g, "");
  // "+32 50 12 34 56": the country code is 3 digits for BE (1-3 digits generally),
  // the national number follows and needs its trunk 0 ("050123456").
  let national = digits;
  if (plus) {
    const cc = plus[1];
    national = digits.startsWith(cc) ? digits.slice(cc.length) : digits;
    if (!national.startsWith("0")) national = "0" + national;
  } else if (!digits.startsWith("0") && digits.length === 9) {
    national = "0" + digits;
  }
  return national.replace(/\D/g, "").slice(-10);
}

/** Normalise an address: lowercase, street abbreviations expanded, punctuation removed. */
export function normaliseAddress(raw: string): string {
  return raw
    .toLowerCase()
    // "Kerkstr." / "Kerkstr" -> "kerkstraat": the abbreviation is a word suffix.
    .replace(/str\.?(?=\s|\d|$)/g, "straat")
    .replace(/\b(ave|av)\.?(?=\s|\d|$)/g, "avenue")
    .replace(/\brd\.?(?=\s|\d|$)/g, "road")
    .replace(/\bst\.?(?=\s|\d|$)/g, "street")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normaliseName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(bv|nv|vzw|ab|sprl|sa|gmbh|ltd|inc|llc)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Do two normalised values refer to the same thing? */
function same(field: NapField["field"], a: string, b: string): boolean {
  if (field === "phone") return a === b;
  if (field === "name") {
    // Compare significant words so legal suffixes ("BV") and word order don't matter.
    const wa = a.split(" ").filter((w) => w.length > 1);
    const wb = b.split(" ").filter((w) => w.length > 1);
    const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
    return short.length > 0 && short.every((w) => long.includes(w));
  }
  // Address: one containing the other's street part is usually a format difference.
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return long.includes(short) || short.split(" ").filter((w) => w.length > 3).every((w) => long.includes(w));
}

export function checkNapConsistency(sources: NapSource[]): NapConsistency {
  const norm: Record<NapField["field"], (s: string) => string> = { name: normaliseName, address: normaliseAddress, phone: normalisePhone };
  const fields: NapField[] = [];
  const problems: string[] = [];
  for (const field of ["name", "address", "phone"] as const) {
    const values = sources
      .map((s) => ({ source: s.source, raw: s[field] }))
      .filter((v): v is { source: string; raw: string } => typeof v.raw === "string" && v.raw.trim().length > 0)
      .map((v) => ({ source: v.source, value: norm[field](v.raw), raw: v.raw }));
    if (values.length === 0) {
      fields.push({ field, status: "missing", values: [] });
      continue;
    }
    if (values.length === 1) {
      fields.push({ field, status: "single-source", values: values.map(({ source, raw }) => ({ source, value: raw })) });
      continue;
    }
    const disagree = values.some((v, i) => values.some((w, j) => i < j && !same(field, v.value, w.value)));
    fields.push({
      field,
      status: disagree ? "inconsistent" : "consistent",
      values: values.map(({ source, raw }) => ({ source, value: raw })),
      note: disagree ? `Sources disagree on the ${field}.` : undefined,
    });
    if (disagree) problems.push(`${field} differs between ${values.map((v) => v.source).join(" and ")}`);
  }
  const comparable = fields.filter((f) => f.status === "consistent" || f.status === "inconsistent");
  const score = comparable.length ? comparable.filter((f) => f.status === "consistent").length / comparable.length : 0;
  return { fields, score: Math.round(score * 100) / 100, problems };
}
