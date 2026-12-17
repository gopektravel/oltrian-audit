import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { Card, ConfidenceBadge, SectionTitle, SeverityBadge } from "@/components/ui/kit";
import { setFindingStatusAction } from "../../actions";

const SPECIALIST_LABEL: Record<string, string> = {
  ollie: "Ollie · automation",
  web: "Web · website",
  spark: "Spark · marketing",
  scout: "Scout · lead gen",
  echo: "Echo · communication",
  synthesis: "Synthesis",
  review: "Review",
  research: "Research",
};

export default async function FindingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  if (!(await repo.getAudit(id))) notFound();
  const findings = await repo.listFindings(id);
  const groups = [...new Set(findings.map((f) => f.specialist))];

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Findings"
        title="What the specialists found"
        sub="Every finding is evidence-labelled. Accept, dismiss or correct them - your decisions are versioned and only accepted findings shape the shared report."
      />
      {findings.length === 0 && <Card className="p-8 text-sm text-muted">Findings appear after the specialist assessment stage.</Card>}
      {groups.map((g) => (
        <Card key={g} className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <h3 className="display text-[15px] text-forest">{SPECIALIST_LABEL[g] ?? g}</h3>
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted">{findings.filter((f) => f.specialist === g).length}</span>
          </div>
          <ul className="divide-y divide-line">
            {findings.filter((f) => f.specialist === g).map((f) => (
              <li key={f.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-charcoal">{f.title}</span>
                      <SeverityBadge severity={f.severity} />
                      <ConfidenceBadge confidence={f.confidence} />
                      {f.status !== "open" && <span className="font-mono text-[10px] uppercase tracking-wider text-muted">{f.status}</span>}
                    </div>
                    {f.detail && <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted">{f.detail}</p>}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {f.status === "open" ? (
                      <>
                        <form action={setFindingStatusAction.bind(null, id, f.id, "accepted")}>
                          <button className="rounded-full px-2.5 py-1 text-[12px] text-leaf-ink hover:bg-leaf/10">Accept</button>
                        </form>
                        <form action={setFindingStatusAction.bind(null, id, f.id, "dismissed")}>
                          <button className="rounded-full px-2.5 py-1 text-[12px] text-muted hover:bg-ivory">Dismiss</button>
                        </form>
                      </>
                    ) : (
                      <form action={setFindingStatusAction.bind(null, id, f.id, "open")}>
                        <button className="rounded-full px-2.5 py-1 text-[12px] text-muted hover:bg-ivory">Reopen</button>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
