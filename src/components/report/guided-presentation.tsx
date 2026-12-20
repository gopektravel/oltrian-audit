"use client";

/**
 * Guided presentation: the 10-minute story that sits above the comprehensive report.
 *
 * One screen per idea, restrained motion (disabled under prefers-reduced-motion),
 * keyboard navigation (arrows/space/Home/End), fullscreen and mobile support.
 * Every slide degrades gracefully: when the underlying evidence is missing the
 * slide says so instead of inventing a number.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CustomerReport } from "@/report/customer";

const money = (n: number | undefined, currency: string) => {
  if (n === undefined || !Number.isFinite(n)) return "unknown";
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${Math.round(n).toLocaleString("en")}`;
  }
};

interface Slide {
  id: string;
  kicker: string;
  title: string;
  body: React.ReactNode;
}

export function GuidedPresentation({ report }: { report: CustomerReport }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const { currency } = report.business;

  const slides = useMemo<Slide[]>(() => {
    const h = report.headline;
    const top = [...report.opportunities].sort((a, b) => rank(a.impact) - rank(b.impact) || rank(b.effort) - rank(a.effort)).slice(0, 3);
    const comparison = report.market?.competitorComparison;
    const ahead = comparison?.aheadWhere ?? [];
    const reviews = report.market?.reviews ?? [];
    const out: Slide[] = [];

    out.push({
      id: "opening",
      kicker: "The opportunity",
      title: `${report.business.name}: grow without adding headcount.`,
      body: (
        <div className="grid gap-6 sm:grid-cols-3">
          <Stat label="Estimated monthly contribution" value={money(h?.profitMonthly, currency)} />
          <Stat label="Time recoverable per month" value={h ? `${Math.round(h.hoursMonthly)} hours` : "unknown"} />
          <Stat label="Priority opportunities" value={h ? String(h.opportunityCount) : String(report.opportunities.length)} />
          {h?.readinessScore !== undefined && <Stat label="Specialist readiness" value={`${h.readinessScore}/100`} />}
        </div>
      ),
    });

    if (report.executiveSummary) {
      out.push({ id: "summary", kicker: "In one paragraph", title: "What we found.", body: <p className="max-w-3xl text-lg leading-relaxed text-charcoal">{report.executiveSummary}</p> });
    }

    if (top.length) {
      out.push({
        id: "strongest",
        kicker: "Strongest opportunities",
        title: "Where the biggest wins are.",
        body: (
          <ol className="grid gap-4 md:grid-cols-3">
            {top.map((o, n) => (
              <li key={o.id} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="font-mono text-[11px] text-leaf-ink">0{n + 1} · {o.specialist}</div>
                <div className="display mt-2 text-lg leading-snug text-forest">{o.title}</div>
                <p className="mt-2 text-[13px] leading-relaxed text-muted">{o.description}</p>
                {o.financial && o.financial.profitMonthly > 0 && (
                  <div className="mt-3 font-mono text-[12px] text-forest">{money(o.financial.profitMonthly, currency)} / month</div>
                )}
                {o.financial && o.financial.capacityHoursMonthly > 0 && (
                  <div className="font-mono text-[11px] text-muted">{Math.round(o.financial.capacityHoursMonthly)} h/month recoverable</div>
                )}
              </li>
            ))}
          </ol>
        ),
      });
    }

    const journeys = report.evidence?.find((e) => e.collector === "journeys");
    if (journeys || report.website) {
      out.push({
        id: "experience",
        kicker: "What your customers experience",
        title: "Your website, tested the way a customer uses it.",
        body: (
          <div className="grid gap-4 md:grid-cols-2">
            {journeys && <FindingCard title="Customer journeys (mobile)" claim={journeys.claim} />}
            {report.website?.performance?.score !== undefined && <FindingCard title="Website performance" claim={`Lighthouse performance ${report.website.performance.score}/100${report.website.performance.lcpMs ? ` · LCP ${Math.round(report.website.performance.lcpMs)} ms` : ""}`} />}
            {report.website?.structuredData && <FindingCard title="Structured data" claim={report.website.structuredData.types.length ? `Declared: ${report.website.structuredData.types.join(", ")}` : "No structured data on the page"} />}
          </div>
        ),
      });
    }

    if (comparison?.rows.length) {
      out.push({
        id: "competitors",
        kicker: "Where competitors are ahead",
        title: ahead.length ? `${ahead.length} area(s) where nearby competitors beat you.` : "You lead on every measured metric - keep it that way.",
        body: (
          <div className="space-y-3">
            <ul className="grid gap-2 md:grid-cols-2">
              {comparison.rows.map((r) => (
                <li key={r.metric} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-paper px-4 py-2.5 text-[13px]">
                  <span className="text-charcoal">{r.metric}</span>
                  <span className="flex items-center gap-2 font-mono text-[12px]">
                    <span className={r.competitorAhead ? "text-rust" : "text-leaf-ink"}>you {r.prospect}</span>
                    {r.competitors.slice(0, 1).map((c) => <span key={c.name} className="text-muted">vs {c.value}</span>)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[12px] text-muted">Competitors measured with the same tools as your own website on {comparison.collectedAt.slice(0, 10)}. {comparison.limitations[0]}</p>
          </div>
        ),
      });
    }

    if (reviews.length) {
      out.push({
        id: "reputation",
        kicker: "What customers are saying",
        title: "Your reputation, as customers see it.",
        body: (
          <ul className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
            {reviews.map((r) => (
              <li key={r.platform} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="eyebrow">{r.platform}</div>
                <div className="display mt-1 text-3xl text-forest">{r.rating ?? "?"}<span className="text-base text-muted"> / 5</span></div>
                <div className="mt-1 text-[13px] text-muted">{r.count ?? 0} reviews</div>
              </li>
            ))}
          </ul>
        ),
      });
    }

    if (report.roadmap.length) {
      out.push({
        id: "change",
        kicker: "What could change",
        title: "A plan in three horizons.",
        body: (
          <ol className="grid gap-4 md:grid-cols-3">
            {report.roadmap.slice(0, 3).map((p) => (
              <li key={p.phase} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="eyebrow">{p.horizon}</div>
                <div className="display mt-1 text-lg text-forest">{p.phase}</div>
                <ul className="mt-2 space-y-1.5 text-[13px] text-charcoal">{p.actions.slice(0, 4).map((a) => <li key={a} className="flex gap-2"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-leaf" aria-hidden />{a}</li>)}</ul>
              </li>
            ))}
          </ol>
        ),
      });
    }

    if (report.synthesis.sequencing.length || report.synthesis.recommendedSpecialists.length) {
      out.push({
        id: "strategy",
        kicker: "Your recommended strategy",
        title: "What to do, in what order.",
        body: (
          <div className="space-y-4">
            {report.synthesis.sequencing.length > 0 && (
              <ol className="space-y-2 text-[15px] text-charcoal">{report.synthesis.sequencing.slice(0, 6).map((s, n) => <li key={n} className="flex gap-3"><span className="font-mono text-[12px] text-leaf-ink">{String(n + 1).padStart(2, "0")}</span>{String(s)}</li>)}</ol>
            )}
            <div className="flex flex-wrap gap-2">
              {report.synthesis.recommendedSpecialists.map((s) => <span key={s} className="rounded-full border border-lime bg-lime/30 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-forest">{s}</span>)}
              {report.synthesis.unnecessarySpecialists.map((s) => <span key={s} className="rounded-full border border-line px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-muted line-through">{s}</span>)}
            </div>
          </div>
        ),
      });
    }

    const base = report.finance.baseline;
    if (base) {
      out.push({
        id: "decision",
        kicker: "Make a decision",
        title: "The numbers behind the recommendation.",
        body: (
          <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-4">
            <Stat label="Monthly contribution" value={money(base.totals.profitMonthly, currency)} />
            <Stat label="First-year net" value={money(base.totals.netProfitFirstYear, currency)} />
            <Stat label="Investment" value={money(base.totals.implementationCost, currency)} />
            <Stat label="Payback" value={base.totals.paybackMonths ? `${base.totals.paybackMonths} months` : "unknown"} />
          </div>
        ),
      });
    }

    out.push({
      id: "next",
      kicker: "Next",
      title: "Explore the full report.",
      body: (
        <p className="max-w-2xl text-[15px] leading-relaxed text-muted">
          Every number here links back to evidence in the comprehensive report: research, specialist assessments, calculations and their limitations.
          {report.contact?.website && <> More at <a href={report.contact.website} className="text-leaf-ink underline">{report.contact.website}</a>.</>}
        </p>
      ),
    });
    return out;
  }, [report, currency]);

  const n = slides.length;
  const go = useCallback((to: number) => setI((prev) => Math.max(0, Math.min(n - 1, to ?? prev))), [n]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (["ArrowRight", "ArrowDown", " ", "PageDown"].includes(e.key)) { e.preventDefault(); go(i + 1); }
      else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(i - 1); }
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, n, go]);

  const s = slides[i];
  return (
    <div ref={ref} className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] tabular-nums text-muted">{String(i + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</span>
          <div className="flex gap-1" aria-hidden>
            {slides.map((x, k) => <span key={x.id} className={`h-1 rounded-full transition-all ${k === i ? "w-6 bg-forest" : k < i ? "w-2 bg-leaf" : "w-2 bg-line"}`} />)}
          </div>
        </div>
        <button
          type="button"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : ref.current?.requestFullscreen?.())}
          className="rounded-full border border-line px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-muted hover:border-forest hover:text-forest"
        >
          Fullscreen
        </button>
      </div>

      <section key={s.id} aria-live="polite" className="reveal flex flex-1 flex-col justify-center py-10 md:py-16">
        <div className="eyebrow">{s.kicker}</div>
        <h1 className="display mt-3 max-w-4xl text-3xl leading-tight text-forest md:text-5xl">{s.title}</h1>
        <div className="mt-8 md:mt-10">{s.body}</div>
      </section>

      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        <button type="button" onClick={() => go(i - 1)} disabled={i === 0} className="rounded-full border border-line px-4 py-1.5 text-[13px] text-charcoal transition-colors hover:border-forest hover:text-forest disabled:opacity-40">
          ← Previous
        </button>
        <span className="hidden font-mono text-[10px] uppercase tracking-wider text-muted sm:inline">use ← → to navigate</span>
        <button type="button" onClick={() => go(i + 1)} disabled={i === n - 1} className="rounded-full bg-forest px-4 py-1.5 text-[13px] text-ivory transition-colors hover:bg-forest-soft disabled:opacity-40">
          Next →
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="display mt-1 text-2xl text-forest md:text-[28px]">{value}</div>
    </div>
  );
}

function FindingCard({ title, claim }: { title: string; claim: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
      <div className="eyebrow">{title}</div>
      <p className="mt-2 text-[14px] leading-relaxed text-charcoal">{claim}</p>
    </div>
  );
}

const rank = (v: string) => (v === "high" ? 0 : v === "medium" ? 1 : 2);
