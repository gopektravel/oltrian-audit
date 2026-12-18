import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { toCustomerReport } from "@/report/customer";
import type { ReportDocument } from "@/report/document";
import { CustomerReportView } from "@/components/report/report-view";
import { GuidedPresentation } from "@/components/report/guided-presentation";
import { AuditHistory } from "@/components/report/audit-history";
import { selectPreviousReport } from "@/report/compare";

export const metadata: Metadata = { title: "Presentation", robots: { index: false, follow: false } };

/**
 * Presentation mode: the customer-safe report, no editing controls.
 * ?mode=guided shows the ten-minute guided deck; the full report stays one
 * link away. Default is the complete report for screen sharing.
 */
export default async function PresentationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ mode?: string }> }) {
  if (!(await isOperator())) redirect("/login");
  const { id } = await params;
  const { mode } = await searchParams;
  const repo = await getRepo();
  const report = await repo.getReport(id);
  if (!report) notFound();
  const customer = toCustomerReport(report.document as unknown as ReportDocument);
  if (mode === "history") {
    // Compare against the most recent EARLIER audit of the same business that has a report.
    const audit = await repo.getAudit(id);
    const earlier = audit
      ? await selectPreviousReport(repo, audit, (a) => repo.priorAudits(a))
      : null;
    const prevReport = earlier ? await repo.getReport(earlier.id) : null;
    return (
      <main className="min-h-screen bg-ivory px-4 py-8 md:px-8">
        <div className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <Link href={`/audits/${id}`} className="eyebrow hover:text-forest">← Audit workspace</Link>
          <div className="seg" role="tablist" aria-label="View">
            <Link href={`/present/${id}?mode=guided`}>Guided</Link>
            <Link href={`/present/${id}`}>Full report</Link>
            <Link href={`/present/${id}?mode=history`} data-active="true">History</Link>
          </div>
        </div>
        <div className="mx-auto max-w-5xl">
          {prevReport ? (
            <AuditHistory
              previous={toCustomerReport(prevReport.document as unknown as ReportDocument)}
              current={customer}
              previousId={earlier!.id}
              currentId={id}
            />
          ) : (
            <p className="rounded-[var(--radius-card)] border border-line bg-paper p-8 text-center text-sm text-muted">
              No earlier audit of this business yet - run a re-audit first and the comparison appears here.
            </p>
          )}
        </div>
      </main>
    );
  }
  if (mode === "guided") {
    return (
      <main className="min-h-screen bg-ivory px-4 py-8 md:px-8">
        <div className="mx-auto mb-6 flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <Link href={`/audits/${id}`} className="eyebrow hover:text-forest">← Audit workspace</Link>
          <div className="seg" role="tablist" aria-label="View">
            <Link href={`/present/${id}?mode=guided`} data-active="true">Guided</Link>
            <Link href={`/present/${id}`}>Full report</Link>
          </div>
        </div>
        <GuidedPresentation report={customer} />
      </main>
    );
  }
  return <CustomerReportView report={customer} mode="preview" />;
}
