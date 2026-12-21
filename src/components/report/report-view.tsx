/**
 * The customer report renderer: one comprehensive interactive webpage.
 * Server component; used by /r/[token] (shared) and /audits/[id]/preview (internal).
 */

import type { CustomerReport } from "@/report/customer";
import { REPORT_SECTIONS } from "@/report/customer";
import { Badge, Card, ConfidenceBadge, SeverityBadge } from "@/components/ui/kit";
import { formatMoney } from "@/finance/engine";
import { ScenarioSimulator } from "@/components/report/scenario-simulator";
import { OpportunityChart } from "@/components/report/opportunity-chart";
import { brand } from "@/config/brand";

const SPECIALIST_META: Record<string, { name: string; job: string; tone: string }> = {
  ollie: { name: brand.specialists.ollie.name, job: brand.specialists.ollie.job, tone: "#4ead79" },
  web: { name: brand.specialists.web.name, job: brand.specialists.web.job, tone: "#4a7fa5" },
  spark: { name: brand.specialists.spark.name, job: brand.specialists.spark.job, tone: "#c98a2b" },
  scout: { name: brand.specialists.scout.name, job: brand.specialists.scout.job, tone: "#8a6d3b" },
  echo: { name: brand.specialists.echo.name, job: brand.specialists.echo.job, tone: "#7d5aa5" },
};

export function CustomerReportView({ report, mode = "shared" }: { report: CustomerReport; mode?: "shared" | "preview" }) {
  const cur = report.business.currency;
  const base = report.finance.baseline;
  return (
    <article className="mx-auto max-w-5xl px-4 pb-24 md:px-8">
      {/* Hero */}
      <header className="pt-10 md:pt-14">
        <div className="eyebrow">
          {brand.wordmark} · business strategy {mode === "preview" ? "· preview" : ""}
        </div>
        <h1 className="display mt-4 text-[34px] leading-[1.05] text-forest md:text-[52px]">
          {report.business.name}
          <span className="serif-accent text-leaf-ink">.</span>
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted md:text-base">
          {report.business.industry ? `${report.business.industry} · ` : ""}
          {report.business.location ?? ""} {report.business.website ? `· ${report.business.website.replace(/^https?:\/\//, "")}` : ""}
        </p>
        {report.headline && (
          <dl className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line md:grid-cols-4">
            {[
              ["Profit potential / month", base ? formatMoney(report.headline.profitMonthly, cur) : "-"],
              ["Hours freed / month", `${Math.round(report.headline.hoursMonthly)}`],
              ["Opportunities", `${report.headline.opportunityCount}`],
              ["Specialist readiness", report.headline.readinessScore !== undefined ? `${report.headline.readinessScore}/100` : "-"],
            ].map(([k, v]) => (
              <div key={k} className="bg-paper px-5 py-5">
                <dt className="eyebrow">{k}</dt>
                <dd className="display mt-2 text-[22px] tabular-nums text-forest md:text-2xl">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          generated {new Date(report.generatedAt).toLocaleDateString()} · baseline scenario · estimates, not guarantees
        </p>
      </header>

      {/* Nav */}
      <nav aria-label="Report sections" className="sticky top-0 z-30 -mx-4 mt-10 border-y border-line bg-ivory/90 px-4 py-2.5 backdrop-blur md:-mx-8 md:px-8">
        <ol className="flex gap-1 overflow-x-auto text-[12px] whitespace-nowrap">
          {REPORT_SECTIONS.map((s, i) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="rounded-full px-2.5 py-1.5 text-muted transition-colors hover:bg-forest/5 hover:text-forest">
                <span className="mr-1 font-mono text-[10px] text-leaf-ink">{String(i + 1).padStart(2, "0")}</span>
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="space-y-16 pt-12">
        {/* 1 Summary */}
        <section id="summary" className="scroll-mt-20">
          <SectionHead n={1} title="Executive summary" />
          <p className="mt-4 max-w-3xl text-[16.5px] leading-[1.75] text-charcoal">{report.executiveSummary}</p>
          {report.objectives.length > 0 && (
            <div className="mt-6 flex flex-wrap gap-1.5">
              <span className="eyebrow mr-1 self-center">Your goals</span>
              {report.objectives.map((o) => (
                <Badge key={o} tone="lime">{o}</Badge>
              ))}
            </div>
          )}
        </section>

        {/* 2 Business overview */}
        <section id="business" className="scroll-mt-20">
          <SectionHead n={2} title="Business overview" />
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Card className="p-5">
              <h3 className="display text-[15px] text-forest">What is strong today</h3>
              <ul className="mt-3 space-y-2">
                {report.strengths.slice(0, 6).map((s) => (
                  <li key={s} className="flex gap-2 text-[13.5px] leading-snug text-charcoal"><span className="mt-1.5 dot dot-strength" aria-hidden />{s}</li>
                ))}
                {report.strengths.length === 0 && <li className="text-[13px] text-muted">No verified strengths yet.</li>}
              </ul>
            </Card>
            <Card className="p-5">
              <h3 className="display text-[15px] text-forest">What is holding it back</h3>
              <ul className="mt-3 space-y-2">
                {report.weaknesses.slice(0, 6).map((s) => (
                  <li key={s} className="flex gap-2 text-[13.5px] leading-snug text-charcoal"><span className="mt-1.5 dot dot-high" aria-hidden />{s}</li>
                ))}
                {report.weaknesses.length === 0 && <li className="text-[13px] text-muted">No verified weaknesses yet.</li>}
              </ul>
            </Card>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <SwotList title="Opportunities" tone="leaf" items={report.swot.opportunities.slice(0, 8)} />
            <SwotList title="Risks to watch" tone="amber" items={report.swot.threats.slice(0, 8)} />
          </div>
        </section>

        {/* 3 Readiness */}
        <section id="readiness" className="scroll-mt-20">
          <SectionHead n={3} title="Digital readiness" />
          <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            {Object.entries(report.digitalReadiness).map(([k, v]) => (
              <Card key={k} className="p-5">
                <div className="eyebrow capitalize">{k}</div>
                <div className="display mt-2 text-3xl tabular-nums text-forest">{v ?? "–"}</div>
                <div className="mt-3 h-1 rounded-full bg-line">
                  <div className="h-1 rounded-full bg-leaf" style={{ width: `${v ?? 0}%` }} />
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* 4 Website */}
        {report.website && (
          <section id="website" className="scroll-mt-20">
            <SectionHead n={4} title="Website intelligence" />
            <Card className="mt-4 p-5 md:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] text-leaf-ink">{report.website.url}</span>
                <Badge tone={report.website.reachable ? "leaf" : "rust"}>{report.website.reachable ? "reachable" : "unreachable"}</Badge>
                <Badge tone={report.website.https ? "leaf" : "amber"}>{report.website.https ? "HTTPS" : "no HTTPS"}</Badge>
                <Badge tone="forest">{report.website.pagesCrawled} pages analysed</Badge>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-[13px] md:grid-cols-3">
                <div><dt className="eyebrow">Detected technology</dt><dd className="mt-1">{report.website.technologies.join(", ") || "none detected"}</dd></div>
                <div><dt className="eyebrow">Analytics</dt><dd className="mt-1">{report.website.analytics.join(", ") || "none detected"}</dd></div>
                <div><dt className="eyebrow">Structured data</dt><dd className="mt-1">{report.website.structuredData?.types.join(", ") || "none"}{report.website.structuredData?.errors.length ? ` (${report.website.structuredData.errors.length} errors)` : ""}</dd></div>
              </dl>
              {report.website.metadata && (
                <div className="mt-5 flex flex-wrap gap-1.5">
                  {Object.entries(report.website.metadata).map(([k, v]) => (
                    <Badge key={k} tone={v ? "leaf" : "amber"}>{k.replace(/([A-Z])/g, " $1").toLowerCase()}: {String(v)}</Badge>
                  ))}
                </div>
              )}
            </Card>
          </section>
        )}

        {/* 4b Market & visibility */}
        {report.market && (report.market.maps?.found || report.market.localCompetitors?.length || report.market.aiVisibility || report.market.social?.length) && (
          <section id="market" className="scroll-mt-20">
            <SectionHead n={5} title="Market & visibility" sub="Local presence, reviews, competitors, social channels and how discoverable the business is to AI search." />
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <Card className="p-5">
                <div className="eyebrow mb-3">Local presence</div>
                {report.market.maps?.found ? (
                  <dl className="space-y-1.5 text-[13px]">
                    <div className="flex justify-between gap-3"><dt className="text-muted">Google listing</dt><dd className="text-right">{report.market.maps.name ?? "found"}</dd></div>
                    {report.market.maps.rating !== undefined && <div className="flex justify-between gap-3"><dt className="text-muted">Rating</dt><dd className="tabular-nums">{report.market.maps.rating} ({report.market.maps.reviewCount ?? 0} reviews)</dd></div>}
                    {report.market.maps.categories?.length ? <div className="flex justify-between gap-3"><dt className="text-muted">Category</dt><dd className="text-right">{report.market.maps.categories.join(", ")}</dd></div> : null}
                    {report.market.maps.address && <div className="flex justify-between gap-3"><dt className="text-muted">Address</dt><dd className="text-right">{report.market.maps.address}</dd></div>}
                  </dl>
                ) : (
                  <p className="text-[13px] text-muted">No verified Google Maps listing was found - claimed listings and local SEO would be the first fix.</p>
                )}
                {report.market.social?.length ? (
                  <div className="mt-4">
                    <div className="eyebrow mb-2">Social profiles</div>
                    <div className="flex flex-wrap gap-1.5">
                      {report.market.social.map((s) => (
                        <Badge key={s.platform} tone={s.url ? (s.status === "restricted" ? "amber" : "forest") : "neutral"} title={s.url ? `${s.url}${s.status ? ` (${s.status})` : ""}` : "checked, no profile found"}>
                          {s.platform}{s.status === "restricted" ? " · restricted" : s.url ? "" : " · none found"}
                        </Badge>
                      ))}
                    </div>
                    <p className="mt-2 text-[11px] text-muted">"None found" means research completed without a trace; a blocked platform is marked restricted, never absent.</p>
                  </div>
                ) : null}
              </Card>
              <Card className="p-5">
                <div className="eyebrow mb-3">AI search visibility</div>
                {report.market.aiVisibility ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={report.market.aiVisibility.verdict === "open" ? "leaf" : report.market.aiVisibility.verdict === "blocked" ? "rust" : "amber"}>
                        {report.market.aiVisibility.verdict}
                      </Badge>
                      <Badge tone={report.market.aiVisibility.llmsTxt ? "leaf" : "neutral"}>llms.txt {report.market.aiVisibility.llmsTxt ? "present" : "absent"}</Badge>
                    </div>
                    {report.market.aiVisibility.blocked.length > 0 && (
                      <p className="mt-3 text-[13px] leading-relaxed text-muted">
                        Blocked for: <span className="text-charcoal">{report.market.aiVisibility.blocked.join(", ")}</span>. If you want to be recommended by AI assistants, these need to be allowed in robots.txt.
                      </p>
                    )}
                    {report.market.aiVisibility.blocked.length === 0 && <p className="mt-3 text-[13px] leading-relaxed text-muted">All main AI crawlers are allowed. Content is accessible for AI search.</p>}
                  </>
                ) : (
                  <p className="text-[13px] text-muted">No website to evaluate for AI crawler access.</p>
                )}
              </Card>
            </div>
            {report.market.competitorComparison && report.market.competitorComparison.rows.length > 0 && (
              <Card className="mt-4 overflow-hidden">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
                  <div className="eyebrow">Measured comparison with nearby competitors</div>
                  <span className="font-mono text-[10px] text-muted">collected {report.market.competitorComparison.collectedAt.slice(0, 10)}</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-left font-mono text-[10px] uppercase tracking-wider text-muted">
                        <th className="px-5 py-2 font-normal">Metric</th>
                        <th className="px-3 py-2 font-normal">You</th>
                        {[...new Set(report.market.competitorComparison.rows.flatMap((r) => r.competitors.map((c) => c.name)))].slice(0, 3).map((n) => (
                          <th key={n} className="px-3 py-2 font-normal">{n}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {report.market.competitorComparison.rows.map((r) => (
                        <tr key={r.metric} className="border-b border-line/60 last:border-0">
                          <td className="px-5 py-2 text-charcoal">{r.metric}</td>
                          <td className={`px-3 py-2 tabular-nums ${r.competitorAhead ? "text-rust" : "text-leaf-ink"}`}>{r.prospect}</td>
                          {[...new Set(report.market!.competitorComparison!.rows.flatMap((x) => x.competitors.map((c) => c.name)))].slice(0, 3).map((n) => (
                            <td key={n} className="px-3 py-2 tabular-nums text-charcoal">{r.competitors.find((c) => c.name === n)?.value ?? <span className="text-muted">not verified</span>}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="grid gap-4 border-t border-line px-5 py-4 md:grid-cols-2">
                  <div>
                    <div className="eyebrow mb-2">Where competitors are ahead</div>
                    {report.market.competitorComparison.aheadWhere.length ? (
                      <ul className="space-y-1 text-[13px]">{report.market.competitorComparison.aheadWhere.map((m) => <li key={m} className="flex gap-2"><span className="mt-1.5 dot dot-high" aria-hidden />{m}</li>)}</ul>
                    ) : (
                      <p className="text-[13px] text-muted">No measured metric where a competitor beats you.</p>
                    )}
                    {/* Count metrics where at least one competitor is ahead, per named business. */}
                    {(() => {
                      const rows = report.market!.competitorComparison!.rows.filter((r) => r.competitorAhead);
                      const counts = new Map<string, number>();
                      for (const r of rows) for (const c of r.competitors) if (c.value !== "not verified") counts.set(c.name, (counts.get(c.name) ?? 0) + 1);
                      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
                      if (!ranked.length) return null;
                      return (
                        <p className="mt-2 text-[12px] text-muted">
                          Ahead of you on {rows.length} metric(s): {ranked.map(([n, k]) => `${n} (${k})`).join(", ")}. Measured values only.
                        </p>
                      );
                    })()}
                  </div>
                  <div>
                    <div className="eyebrow mb-2">Where you are ahead</div>
                    {report.market.competitorComparison.aheadThere.length ? (
                      <ul className="space-y-1 text-[13px]">{report.market.competitorComparison.aheadThere.map((m) => <li key={m} className="flex gap-2"><span className="mt-1.5 dot dot-strength" aria-hidden />{m}</li>)}</ul>
                    ) : (
                      <p className="text-[13px] text-muted">No measured metric where you lead.</p>
                    )}
                  </div>
                </div>
                <ul className="border-t border-line px-5 py-3 text-[11px] leading-relaxed text-muted">
                  {report.market.competitorComparison.limitations.map((l) => <li key={l}>{l}</li>)}
                </ul>
              </Card>
            )}
            {report.market.localCompetitors && report.market.localCompetitors.length > 0 && (
              <Card className="mt-4 overflow-hidden">
                <div className="border-b border-line px-5 py-3"><div className="eyebrow">Nearby competitors (OpenStreetMap)</div></div>
                <ul className="divide-y divide-line">
                  {report.market.localCompetitors.map((c) => (
                    <li key={c.name} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-[13px]">
                      <span className="font-medium text-charcoal">{c.name}</span>
                      <span className="text-right text-[12px] text-muted">{c.reason}</span>
                      {c.url && <a href={c.url} target="_blank" rel="noreferrer" className="font-mono text-[10px] text-leaf-ink hover:underline">{new URL(c.url).hostname}</a>}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>
        )}

        {/* 5b Proposed messaging (before/after) - labelled as proposals */}
        {report.messaging && report.messaging.rewrites.length > 0 && (
          <section id="messaging" className="scroll-mt-20">
            <SectionHead n="5b" title="Proposed messaging" sub="Before and after for the actual wording on your site. These are proposals, not changes we made." />
            <div className="mt-4 space-y-3">
              {report.messaging.rewrites.filter((r) => r.proposed.trim().length > 0).map((r, i) => (
                <Card key={i} className="overflow-hidden">
                  <div className="border-b border-line px-5 py-2.5 font-mono text-[10px] uppercase tracking-wider text-muted">{r.where}</div>
                  <div className="grid gap-0 md:grid-cols-2">
                    <div className="border-b border-line px-5 py-4 md:border-b-0 md:border-r">
                      <div className="eyebrow mb-1.5">Now</div>
                      <p className="text-[14px] leading-relaxed text-muted line-through decoration-rust/40">{r.current}</p>
                    </div>
                    <div className="px-5 py-4">
                      <div className="eyebrow mb-1.5 text-leaf-ink">Proposed</div>
                      <p className="text-[14px] leading-relaxed text-charcoal">{r.proposed}</p>
                      <p className="mt-2 text-[12px] text-muted">{r.why}</p>
                    </div>
                  </div>
                </Card>
              ))}
              {report.messaging.clarify.length > 0 && (
                <ul className="text-[12px] text-charcoal">{report.messaging.clarify.map((c) => <li key={c}>· {c}</li>)}</ul>
              )}
              {report.messaging.unknowns.length > 0 && (
                <ul className="text-[12px] text-muted">{report.messaging.unknowns.map((u) => <li key={u}>· {u}</li>)}</ul>
              )}
            </div>
          </section>
        )}

        {/* 5 Specialists */}
        <section id="specialists" className="scroll-mt-20">
          <SectionHead n={6} title="Specialist assessments" sub="Each specialist read the same research dossier and assessed one area independently." />
          <div className="mt-4 space-y-3">
            {Object.entries(report.specialists).map(([id, s]) => {
              const meta = SPECIALIST_META[id] ?? { name: id, job: "", tone: "#5f6a61" };
              return (
                <details key={id} className="group rounded-[var(--radius-card)] border border-line bg-paper shadow-[var(--shadow-card)]">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: meta.tone }} aria-hidden />
                    <span className="display text-[15px] text-forest">{meta.name}</span>
                    <span className="hidden text-[12px] text-muted sm:inline">{meta.job}</span>
                    <span className="ml-auto flex items-center gap-2">
                      {s.score !== undefined && <Badge tone="forest">{s.score}/100</Badge>}
                      {s.status === "failed" && <Badge tone="amber">Not assessed</Badge>}
                      <span className="text-muted transition-transform group-open:rotate-45" aria-hidden>+</span>
                    </span>
                  </summary>
                  <div className="border-t border-line px-5 py-4">
                    {s.status === "failed" ? (
                      <div className="max-w-3xl">
                        <Badge tone="amber">Not assessed</Badge>
                        <p className="mt-3 text-[14px] leading-relaxed text-charcoal">{s.summary}</p>
                        <p className="mt-2 text-[13px] text-muted">This section needs a manual review before it can be relied on. No score has been estimated for it.</p>
                      </div>
                    ) : (
                      <>
                        <p className="max-w-3xl text-[14px] leading-relaxed text-charcoal">{s.summary}</p>
                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                          <div>
                            <div className="eyebrow mb-2">Strengths</div>
                            <ul className="space-y-1.5 text-[13px]">{s.strengths.map((x) => <li key={x} className="flex gap-2"><span className="mt-1.5 dot dot-strength" aria-hidden />{x}</li>)}</ul>
                          </div>
                          <div>
                            <div className="eyebrow mb-2">Gaps</div>
                            <ul className="space-y-1.5 text-[13px]">{s.weaknesses.map((x) => <li key={x} className="flex gap-2"><span className="mt-1.5 dot dot-high" aria-hidden />{x}</li>)}</ul>
                          </div>
                        </div>
                        {s.actions.length > 0 && (
                          <div className="mt-4">
                            <div className="eyebrow mb-2">Recommended actions</div>
                            <ol className="list-decimal space-y-1 pl-4 text-[13px] text-charcoal">{s.actions.map((x) => <li key={x}>{x}</li>)}</ol>
                          </div>
                        )}
                        {s.unknowns.length > 0 && (
                          <p className="mt-4 rounded-lg bg-ivory px-3 py-2 text-[12px] text-muted">Not yet known: {s.unknowns.join(" · ")}</p>
                        )}
                      </>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        </section>

        {/* 6 Opportunities */}
        <section id="opportunities" className="scroll-mt-20">
          <SectionHead n={7} title="Opportunities, prioritised" sub="Ordered by impact, then by effort. Each one is tied to a specialist and a financial estimate where the data allows it." />
          <ol className="mt-4 space-y-2.5">
            {report.opportunities.slice(0, 20).map((o, i) => (
              <li key={o.id} className="rounded-[var(--radius-card)] border border-line bg-paper px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-muted">{String(i + 1).padStart(2, "0")}</span>
                  <span className="text-[14px] font-medium text-charcoal">{o.title}</span>
                  <Badge tone="forest">{o.specialist}</Badge>
                  <Badge tone={o.impact === "high" ? "lime" : "neutral"}>impact {o.impact}</Badge>
                  <Badge tone="outline">effort {o.effort}</Badge>
                  <ConfidenceBadge confidence={o.confidence} />
                  {o.financial && o.financial.profitMonthly > 0 && (
                    <span className="ml-auto font-mono text-[12px] tabular-nums text-leaf-ink">+{formatMoney(o.financial.profitMonthly, cur)}/mo</span>
                  )}
                </div>
                <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted">{o.description}</p>
                {o.dependsOn.length > 0 && <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted">depends on {o.dependsOn.join(", ")}</p>}
              </li>
            ))}
          </ol>
        </section>

        {/* 7 Strategy */}
        <section id="strategy" className="scroll-mt-20">
          <SectionHead n={8} title="The combined strategy" sub="Where the specialists reinforce each other - and where they should not all be used." />
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <Card className="p-5 md:col-span-2">
              <div className="eyebrow mb-3">Sequencing</div>
              <ol className="space-y-3">
                {report.synthesis.sequencing.map((s) => (
                  <li key={s.phase} className="flex gap-3">
                    <span className="mt-0.5 shrink-0 rounded-full bg-forest px-2 py-0.5 font-mono text-[10px] uppercase text-ivory">{s.horizon}</span>
                    <div>
                      <div className="text-[13.5px] font-medium text-charcoal">{s.phase}</div>
                      <ul className="mt-1 list-disc pl-4 text-[13px] text-muted">{s.actions.map((a) => <li key={a}>{a}</li>)}</ul>
                    </div>
                  </li>
                ))}
                {report.synthesis.sequencing.length === 0 && <li className="text-[13px] text-muted">No sequencing yet.</li>}
              </ol>
            </Card>
            <div className="space-y-4">
              <Card className="p-5">
                <div className="eyebrow mb-2">Recommended focus</div>
                <div className="flex flex-wrap gap-1.5">
                  {report.synthesis.recommendedSpecialists.map((s) => <Badge key={s} tone="lime">{SPECIALIST_META[s]?.name ?? s}</Badge>)}
                  {report.synthesis.recommendedSpecialists.length === 0 && <span className="text-[13px] text-muted">Not decided.</span>}
                </div>
                {report.synthesis.unnecessarySpecialists.length > 0 && (
                  <>
                    <div className="eyebrow mt-4 mb-2">Not needed now</div>
                    <div className="flex flex-wrap gap-1.5">
                      {report.synthesis.unnecessarySpecialists.map((s) => <Badge key={s} tone="neutral">{SPECIALIST_META[s]?.name ?? s}</Badge>)}
                    </div>
                  </>
                )}
              </Card>
              {report.synthesis.dependencies.length > 0 && (
                <Card className="p-5">
                  <div className="eyebrow mb-2">Dependencies</div>
                  <ul className="space-y-2 text-[12.5px] text-muted">
                    {report.synthesis.dependencies.map((d, i) => (
                      <li key={i}><span className="text-charcoal">{d.from}</span> → <span className="text-charcoal">{d.to}</span>: {d.reason}</li>
                    ))}
                  </ul>
                </Card>
              )}
              {report.synthesis.conflicts.length > 0 && (
                <Card className="border-amber/30 p-5">
                  <div className="eyebrow mb-2 !text-amber">Trade-offs</div>
                  <ul className="space-y-2 text-[12.5px] text-muted">
                    {report.synthesis.conflicts.map((c, i) => (
                      <li key={i}><span className="text-charcoal">{c.between.join(" vs ")}</span>: {c.issue} → {c.resolution}</li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </section>

        {/* 8 Finance */}
        <section id="finance" className="scroll-mt-20">
          <SectionHead n={9} title="Financial scenarios" sub="Deterministic calculations from your answers. Conservative, base and optimistic - every number traceable to an assumption." />
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {report.finance.scenarios.map((s) => (
              <Card key={s.profile} className={`p-5 ${s.profile === "base" ? "border-forest bg-forest text-ivory" : ""}`}>
                <div className={`eyebrow ${s.profile === "base" ? "!text-ivory/60" : ""}`}>{s.profile}</div>
                <div className={`display mt-2 text-[22px] tabular-nums ${s.profile === "base" ? "text-ivory" : "text-forest"}`}>{formatMoney(s.totals.profitMonthly, cur)}<span className="text-[11px] font-normal opacity-60"> /mo</span></div>
                <dl className={`mt-3 space-y-1 text-[12px] ${s.profile === "base" ? "text-ivory/70" : "text-muted"}`}>
                  <div className="flex justify-between"><dt>Freed capacity</dt><dd className="tabular-nums">{Math.round(s.totals.capacityHoursMonthly)} h/mo</dd></div>
                  <div className="flex justify-between"><dt>Payback</dt><dd className="tabular-nums">{s.totals.paybackMonths ? `${s.totals.paybackMonths} mo` : "–"}</dd></div>
                  <div className="flex justify-between"><dt>First-year ROI</dt><dd className="tabular-nums">{s.totals.roiPercent !== null ? `${Math.round(s.totals.roiPercent)}%` : "–"}</dd></div>
                </dl>
              </Card>
            ))}
          </div>
          {base && base.opportunities.some((o) => o.profitMonthly > 0) && (
            <Card className="mt-4 p-5 md:p-6">
              <div className="eyebrow mb-2">Where the value comes from (base scenario)</div>
              <OpportunityChart items={base.opportunities.map((o) => ({ specialist: o.specialist, profit: o.profitMonthly }))} />
            </Card>
          )}
          {report.finance.scenarios.length > 0 && (
            <div className="mt-4">
              <ScenarioSimulator scenarios={report.finance.scenarios} currency={cur} />
            </div>
          )}
          <details className="mt-4 rounded-[var(--radius-card)] border border-line bg-paper px-5 py-4">
            <summary className="cursor-pointer text-[13px] font-medium text-charcoal">Assumptions & limitations</summary>
            <ul className="mt-3 list-disc space-y-1 pl-4 text-[12.5px] text-muted">
              {[...report.finance.assumptions, ...report.finance.limitations].map((a, i) => <li key={i}>{a}</li>)}
            </ul>
          </details>
        </section>

        {/* 9 Roadmap */}
        <section id="roadmap" className="scroll-mt-20">
          <SectionHead n={10} title="Implementation roadmap" />
          <ol className="mt-4 grid gap-3 md:grid-cols-2">
            {report.roadmap.map((r) => (
              <li key={r.phase} className="rounded-[var(--radius-card)] border border-line bg-paper p-5">
                <div className="flex items-center justify-between">
                  <span className="display text-[15px] text-forest">{r.phase}</span>
                  <Badge tone="forest">{r.horizon}</Badge>
                </div>
                <ul className="mt-3 list-disc space-y-1 pl-4 text-[13px] text-muted">{r.actions.map((a) => <li key={a}>{a}</li>)}</ul>
              </li>
            ))}
            {report.roadmap.length === 0 && <li className="text-[13px] text-muted">No roadmap yet.</li>}
          </ol>
        </section>

        {/* 10 Evidence */}
        <section id="evidence" className="scroll-mt-20">
          <SectionHead n={11} title="Evidence & limitations" sub="What this audit rests on - and what it could not know." />
          <Card className="mt-4 divide-y divide-line">
            {report.evidence.slice(0, 30).map((e) => (
              <div key={e.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5 text-[12.5px]">
                <span className="text-charcoal">{e.claim}</span>
                <ConfidenceBadge confidence={e.confidence} />
                {e.reliability && (
                  <span className="font-mono text-[10px] text-muted" title={e.reliability.reason}>
                    {e.reliability.level} {e.reliability.score.toFixed(1)}
                  </span>
                )}
                {e.sourceUrl && (
                  <a href={e.sourceUrl} target="_blank" rel="noreferrer" className="ml-auto max-w-[38%] truncate font-mono text-[10px] text-leaf-ink hover:underline">
                    {e.sourceUrl.replace(/^https?:\/\//, "")}
                  </a>
                )}
              </div>
            ))}
            {report.evidence.length === 0 && <div className="px-5 py-4 text-[13px] text-muted">No stored evidence.</div>}
          </Card>
          <div className="mt-4 rounded-[var(--radius-card)] border border-amber/25 bg-amber/5 p-5">
            <div className="eyebrow mb-2 !text-amber">Limitations - read these</div>
            <ul className="list-disc space-y-1 pl-4 text-[12.5px] leading-relaxed text-charcoal/80">
              {report.limitations.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        </section>

        {/* CTA */}
        <footer className="border-t border-line pt-8 text-center">
          <p className="display text-xl text-forest">Want {brand.company} to implement the plan?</p>
          <p className="mx-auto mt-2 max-w-lg text-[13.5px] leading-relaxed text-muted">
            The intelligence is yours - you can implement everything here yourself. If you want it done for you, {brand.company} implements, integrates, automates and manages it.
          </p>
          {report.contact?.website && (
            <a href={report.contact.website} className="mt-4 inline-block rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-ivory hover:bg-forest-soft">
              Talk to {brand.company}
            </a>
          )}
          <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            {brand.wordmark} · free for prospective customers · {brand.tagline}
          </p>
        </footer>
      </div>
    </article>
  );
}

function SectionHead({ n, title, sub }: { n: number | string; title: string; sub?: string }) {
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-[11px] text-leaf-ink">{typeof n === "number" ? String(n).padStart(2, "0") : n}</span>
        <h2 className="display text-[24px] leading-tight text-forest md:text-[30px]">{title}</h2>
      </div>
      {sub && <p className="mt-2 max-w-2xl pl-8 text-[13.5px] leading-relaxed text-muted">{sub}</p>}
    </div>
  );
}

function SwotList({ title, items, tone }: { title: string; items: string[]; tone: "leaf" | "amber" }) {
  return (
    <Card className="p-5">
      <h3 className="display text-[15px] text-forest">{title}</h3>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {items.map((x) => (
          <li key={x} className="flex gap-2"><span className={`mt-1.5 dot ${tone === "leaf" ? "dot-strength" : "dot-high"}`} aria-hidden />{x}</li>
        ))}
        {items.length === 0 && <li className="text-muted">None identified.</li>}
      </ul>
    </Card>
  );
}
