import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { Accordion, Badge, Card, ConfidenceBadge, SectionTitle } from "@/components/ui/kit";

export default async function EvidencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  if (!(await repo.getAudit(id))) notFound();
  const evidence = await repo.listEvidence(id);
  const byCollector = [...new Set(evidence.map((e) => e.collector))];

  return (
    <div className="space-y-6">
      <SectionTitle
        eyebrow="Evidence"
        title="Everything the research observed"
        sub="Each observation carries its source URL, timestamp and confidence. The report cites these - nothing is claimed without a trace."
        right={<Badge tone="forest">{evidence.length} observations</Badge>}
      />
      {evidence.length === 0 && <Card className="p-8 text-sm text-muted">No evidence yet - run research first.</Card>}
      {byCollector.map((c) => (
        <Accordion
          key={c}
          items={evidence.filter((e) => e.collector === c).map((e) => ({
            summary: (
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted">{e.kind}</span>
                <span className="font-normal text-charcoal">{e.claim}</span>
                <ConfidenceBadge confidence={e.confidence} />
              </span>
            ),
            children: (
              <div className="space-y-1.5 text-[12.5px] text-muted">
                {e.source_url && (
                  <div>
                    source:{" "}
                    <a href={e.source_url} className="break-all text-leaf-ink hover:underline" target="_blank" rel="noreferrer">
                      {e.source_url}
                    </a>
                  </div>
                )}
                <div>observed {new Date(e.observed_at).toLocaleString()}</div>
                <details>
                  <summary className="cursor-pointer text-charcoal">raw value</summary>
                  <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-ivory p-3 text-[11px] leading-relaxed">{JSON.stringify(e.value, null, 2)}</pre>
                </details>
              </div>
            ),
          }))}
        />
      ))}
    </div>
  );
}
