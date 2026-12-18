import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { toCustomerReport } from "@/report/customer";
import type { ReportDocument } from "@/report/document";
import { CustomerReportView } from "@/components/report/report-view";
import { GuidedPresentation } from "@/components/report/guided-presentation";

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
