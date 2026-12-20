import { notFound } from "next/navigation";
import Link from "next/link";
import { getRepo } from "@/lib/server";
import { Badge, Button, Card, Meta, ProgressBar, SectionTitle, Stat, StatusPill } from "@/components/ui/kit";
import { formatMoney } from "@/finance/engine";
import { STAGE_LABELS, STAGES } from "@/coordinator/pipeline";
import { AuditControls } from "./audit-controls";
import { addNoteAction } from "../actions";

export default async function AuditOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  const audit = await repo.getAudit(id);
  if (!audit) notFound();
  const [bi, job, stages, notes, activity, usage, questions, reviews, stageInfo] = await Promise.all([
    repo.getBi(id),
    repo.latestJob(id),
    repo.stageStatus(id),
    repo.listNotes(id),
    repo.listActivity(id, 12),
    repo.usageSummary(id),
    repo.listQuestions(id),
    repo.listReviews(id),
    repo.stageDetails(id),
  ]);
  const identity = bi?.document.identity;
  const answered = questions.filter((q) => q.answer_state === "answered").length;
  const essential = questions.filter((q) => q.priority >= 85);
  const essentialOpen = essential.filter((q) => q.answer_state === "unanswered").length;
  const doneStages = STAGES.filter((s) => stages[s] === "done").length;
  const totalCost = usage.reduce((s, u) => s + Number(u.cost ?? 0), 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-6">
        {/* Pipeline */}
        <Card className="p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="eyebrow">Pipeline</div>
              <div className="display mt-1 text-lg text-forest">
                {job ? `${job.status} ${job.locked_by ? `· ${job.locked_by}` : ""}` : "Not started"}
              </div>
            </div>
            <AuditControls auditId={id} status={audit.status} hasJob={Boolean(job)} awaitingAnswers={audit.status === "awaiting_answers"} />
          </div>
          <ProgressBar className="mt-4" value={doneStages / STAGES.length} label={`${doneStages} of ${STAGES.length} stages`} />
          <ol className="mt-5 grid gap-1.5 sm:grid-cols-2">
            {STAGES.map((s) => {
              const st = stages[s] ?? "pending";
              return (
                <li key={s} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px]">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      st === "done" ? "bg-leaf" : st === "running" ? "bg-sky pulse-soft" : st === "failed" ? "bg-rust" : st === "skipped" ? "bg-line" : "bg-line"
                    }`}
                    aria-hidden
                  />
                  <span className={st === "pending" ? "text-muted" : "text-charcoal"}>
                    {STAGE_LABELS[s]}
                    {st === "skipped" && typeof stageInfo[s]?.stats?.reason === "string" && (
                      <span className="block text-[11px] text-muted">{String(stageInfo[s].stats.reason)}</span>
                    )}
                    {st === "failed" && stageInfo[s]?.error && <span className="block text-[11px] text-rust">{stageInfo[s].error!.slice(0, 140)}</span>}
                  </span>
                  <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-muted">
                    {stageInfo[s]?.durationMs !== undefined ? `${Math.round(stageInfo[s].durationMs! / 1000)}s · ` : ""}
                    {st}
                  </span>
                </li>
              );
            })}
          </ol>
          {job?.error && (
            <p className="mt-4 rounded-lg border border-rust/20 bg-rust/5 px-3 py-2 text-[13px] text-rust">{job.error}</p>
          )}
        </Card>

        {/* Identity */}
        <Card className="p-5 md:p-6">
          <SectionTitle eyebrow="Business profile" title={identity?.name.value ?? audit.business_name} sub={identity?.description?.value} right={<Badge tone="forest">research coverage {Math.round((bi?.coverage ?? 0) * 100)}%</Badge>} />
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-3">
            <Meta label="Website" value={audit.website_url ? <a className="text-leaf-ink hover:underline" href={audit.website_url} target="_blank" rel="noreferrer">{audit.website_url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a> : undefined} />
            <Meta label="Industry" value={audit.industry ?? identity?.industry?.value} />
            <Meta label="Business model" value={audit.business_model ?? identity?.businessModel?.value} />
            <Meta label="Location" value={audit.location ?? identity?.locations[0]?.value.city} />
            <Meta label="Country" value={audit.country ?? identity?.locations[0]?.value.country} />
            <Meta label="Language · currency" value={`${audit.language} · ${audit.currency}`} />
          </dl>
        </Card>

        {/* Questions preview */}
        <Card className="p-5 md:p-6">
          <SectionTitle
            eyebrow="Discovery"
            title="Questions for the owner"
            sub={questions.length ? `${answered} answered of ${questions.length} · ${essentialOpen} essential still open` : "Generated after the first research pass."}
            right={<Link href={`/audits/${id}/questions`} className="text-[13px] font-medium text-leaf-ink hover:underline">Open questionnaire →</Link>}
          />
          {essential.filter((q) => q.answer_state === "unanswered").slice(0, 3).map((q) => (
            <div key={q.key} className="mt-4 flex items-start gap-3 rounded-lg border border-line bg-ivory/50 px-3 py-2.5 text-[13px]">
              <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber" aria-hidden />
              <div>
                <div className="text-charcoal">{q.question}</div>
                {q.why && <div className="mt-0.5 text-muted">{q.why}</div>}
              </div>
            </div>
          ))}
        </Card>

        {/* Notes */}
        <Card className="p-5 md:p-6">
          <SectionTitle eyebrow="Private" title="Internal notes" sub="Never appears in the shared report." />
          <form action={addNoteAction.bind(null, id)} className="mt-4 flex gap-2">
            <input name="body" placeholder="Add a private note…" className="h-10 flex-1 rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-forest" />
            <Button type="submit" variant="outline" size="md">Add</Button>
          </form>
          {notes.length > 0 && (
            <ul className="mt-4 space-y-2">
              {notes.slice(0, 5).map((n) => (
                <li key={n.id} className="rounded-lg bg-ivory/60 px-3 py-2 text-[13px] text-charcoal">
                  {n.body}
                  <span className="ml-2 font-mono text-[10px] text-muted">{new Date(n.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Side column */}
      <aside className="space-y-6">
        <Card className="p-5">
          <div className="eyebrow mb-4">At a glance</div>
          <div className="grid grid-cols-2 gap-5">
            <Stat label="Stages done" value={`${doneStages}/${STAGES.length}`} />
            <Stat label="AI cost" value={totalCost === 0 ? formatMoney(0, audit.currency) : formatMoney(totalCost, audit.currency)} hint="this audit" />
            <Stat label="Review rounds" value={reviews.length} hint={reviews.at(-1)?.verdict} />
            <Stat label="Questions" value={`${answered}/${questions.length}`} />
          </div>
        </Card>
        <Card className="p-5">
          <div className="eyebrow mb-3">Activity</div>
          <ol className="space-y-2.5">
            {activity.length === 0 && <li className="text-[13px] text-muted">Nothing yet.</li>}
            {activity.map((a, i) => (
              <li key={i} className="flex gap-2.5 text-[12px] leading-snug">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-leaf/60" aria-hidden />
                <div>
                  <span className="text-charcoal">{a.event}</span>
                  <span className="ml-1.5 text-muted">{new Date(a.created_at).toLocaleString()}</span>
                </div>
              </li>
            ))}
          </ol>
        </Card>
        {job && (
          <Card className="p-5">
            <div className="eyebrow mb-2">Job</div>
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-charcoal">attempts</span>
              <span className="tabular-nums">{job.attempts}/{job.max_attempts}</span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[13px]">
              <span className="text-charcoal">status</span>
              <StatusPill status={job.status} />
            </div>
          </Card>
        )}
      </aside>
    </div>
  );
}
