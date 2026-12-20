import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { AppShell } from "@/components/app-shell";
import { NewAuditForm } from "./new-audit-form";

export const metadata: Metadata = { title: "New audit" };

/**
 * Start an audit from scratch or from an existing SCOUT prospect.
 * ?from=<company> prefills the form from the read-only SCOUT directory
 * (available only in the OLTRIAN deployment; hidden in forks).
 */
export default async function NewAuditPage({ searchParams }: { searchParams: Promise<{ from?: string; q?: string }> }) {
  if (!(await isOperator())) redirect("/login?next=/audits/new");
  const { from, q } = await searchParams;
  const repo = await getRepo();
  const [prospect, directory] = await Promise.all([from ? repo.getScoutProspect(from) : null, repo.scoutDirectory(q, 12)]);
  const prefill = prospect
    ? {
        businessName: String(prospect.company ?? ""),
        websiteUrl: prospect.website ? String(prospect.website) : undefined,
        country: prospect.country ? String(prospect.country) : undefined,
        industry: prospect.industry ? String(prospect.industry) : undefined,
      }
    : from
      ? { businessName: from }
      : undefined;
  return (
    <AppShell active="/audits" nav={[{ href: "/audits", label: "Audits" }]}>
      <div className="mx-auto max-w-2xl">
        <div className="eyebrow mb-2">
          <Link href="/audits" className="inline-block py-2 hover:text-forest">
            ← All audits
          </Link>
        </div>
        <h1 className="display text-3xl text-forest md:text-4xl">Who are we auditing?</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Only a business name is required. Add a website or Google Maps link to let the research go deeper, and correct anything we detect later.
        </p>
        <NewAuditForm prefill={prefill} scoutCompany={prospect ? String(prospect.company) : undefined} />

        {directory.length > 0 && (
          <div className="mt-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="eyebrow">Or start from SCOUT</div>
                <p className="mt-1 text-[13px] text-muted">Existing prospects, prefilled with what SCOUT already researched.</p>
              </div>
              <form className="flex gap-2" action="/audits/new">
                <input name="q" defaultValue={q ?? ""} placeholder="Search prospects…" className="h-9 w-48 rounded-lg border border-line bg-paper px-3 text-[13px] outline-none focus:border-forest" />
                <button className="rounded-full border border-line bg-paper px-3 text-[12px] text-charcoal hover:border-forest hover:text-forest">Search</button>
              </form>
            </div>
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper">
              {directory.map((p) => (
                <li key={p.company}>
                  <Link href={`/audits/new?from=${encodeURIComponent(p.company)}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 hover:bg-ivory/60">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-charcoal">{p.company}</span>
                      <span className="block truncate font-mono text-[10.5px] text-muted">
                        {[p.industry, p.country, p.website?.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ") || "no details"}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {p.fit_score && <span className="font-mono text-[10px] text-muted">fit {p.fit_score}</span>}
                      <span className="rounded-full border border-line px-2.5 py-0.5 text-[11px] text-leaf-ink">audit →</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </AppShell>
  );
}
