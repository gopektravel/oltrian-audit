import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { toCustomerReport } from "@/report/customer";
import type { ReportDocument } from "@/report/document";
import { CustomerReportView } from "@/components/report/report-view";

export const metadata: Metadata = { title: "Presentation", robots: { index: false, follow: false } };

/** Presentation mode: the customer-safe report, no editing controls, full width for screen sharing. */
export default async function PresentationPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isOperator())) redirect("/login");
  const { id } = await params;
  const repo = await getRepo();
  const report = await repo.getReport(id);
  if (!report) notFound();
  const customer = toCustomerReport(report.document as unknown as ReportDocument);
  return <CustomerReportView report={customer} mode="preview" />;
}
