import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { hashShareToken, shareIsActive } from "@/lib/share";
import { toCustomerReport } from "@/report/customer";
import type { ReportDocument } from "@/report/document";
import { CustomerReportView } from "@/components/report/report-view";

export const metadata: Metadata = {
  title: "Business strategy report",
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Public-but-private customer report.
 * The token is the only credential; it is hashed and compared, then the share is
 * checked for revocation and expiry. No internal payload is ever sent to the client.
 */
export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!token || token.length < 20) notFound();
  const repo = await getRepo();
  const share = await repo.findShareByHash(hashShareToken(token));
  if (!share || !shareIsActive(share)) notFound();
  const report = await repo.getReport(share.audit_id);
  if (!report?.approved_at) notFound();
  void repo.recordShareView(share.id);
  const customer = toCustomerReport(report.document as unknown as ReportDocument);
  return <CustomerReportView report={customer} mode="shared" />;
}
