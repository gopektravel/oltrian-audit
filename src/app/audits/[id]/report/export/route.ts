import { notFound } from "next/navigation";
import { getRepo } from "@/lib/server";
import { isOperator } from "@/lib/auth";

/**
 * Raw report JSON for the operator (copy, archive, external analysis).
 * Not a customer-facing PDF/export - it is the underlying data of the report.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isOperator())) return new Response("unauthorized", { status: 401 });
  const { id } = await params;
  const repo = await getRepo();
  const report = await repo.getReport(id);
  if (!report) notFound();
  return new Response(JSON.stringify(report.document, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="oltrian-audit-${id}.json"`,
      "cache-control": "no-store",
    },
  });
}
