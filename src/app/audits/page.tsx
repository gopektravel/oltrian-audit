import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { AppShell } from "@/components/app-shell";
import { ButtonLink, EmptyState, ProgressBar, StatusPill } from "@/components/ui/kit";
import { logoutAction } from "@/app/login/actions";

export const metadata: Metadata = { title: "Audits" };

export default async function AuditsPage() {
  if (!(await isOperator())) redirect("/login?next=/audits");
  const repo = await getRepo();
  const audits = await repo.listAudits();

  return (
    <AppShell
      active="/audits"
      nav={[{ href: "/audits", label: "Audits" }]}
      actions={
        <>
          <ButtonLink href="/audits/new" size="sm">
            New audit
          </ButtonLink>
          <form action={logoutAction}>
            <button type="submit" className="rounded-full px-2.5 py-1.5 text-[13px] text-muted hover:text-forest">
              Sign out
            </button>
          </form>
        </>
      }
    >
      <div className="reveal">
        <div className="eyebrow mb-2">The desk</div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="display text-3xl text-forest md:text-4xl">Business audits</h1>
          <p className="max-w-sm text-sm leading-relaxed text-muted">
            Research a business, let the five specialists work, answer what only the owner knows, then present or share one report.
          </p>
        </div>
      </div>

      <div className="mt-8">
        {audits.length === 0 ? (
          <EmptyState
            title="No audits yet"
            body="Start from a website, a Google Maps listing or just the business name. Everything else is researched automatically."
            action={<ButtonLink href="/audits/new">Create the first audit</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper">
            {audits.map((a, i) => (
              <li key={a.id} className={`reveal reveal-${Math.min(i, 4)}`}>
                <Link href={`/audits/${a.id}`} className="group grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-4 transition-colors hover:bg-ivory/60 md:grid-cols-[1fr_180px_140px_120px]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-charcoal group-hover:text-forest">{a.business_name}</span>
                      <StatusPill status={a.status} />
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-muted">
                      {a.website_url ?? "no website"} {a.location ? `· ${a.location}` : ""}
                    </div>
                  </div>
                  <div className="hidden md:block">
                    {a.coverage !== null ? <ProgressBar value={a.coverage} label="Research" /> : <span className="text-xs text-muted">-</span>}
                  </div>
                  <div className="hidden text-xs text-muted md:block">{a.stage ? <span className="text-sky">{a.stage}</span> : a.job_status ?? "idle"}</div>
                  <div className="text-right font-mono text-[11px] text-muted">{new Date(a.updated_at).toLocaleDateString()}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
