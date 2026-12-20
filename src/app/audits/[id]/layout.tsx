import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { isOperator } from "@/lib/auth";
import { getRepo } from "@/lib/server";
import { AppShell } from "@/components/app-shell";
import { StatusPill } from "@/components/ui/kit";
import { AuditTabs } from "./tabs";

export const metadata: Metadata = { title: "Audit" };

export default async function AuditLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  if (!(await isOperator())) redirect("/login");
  const { id } = await params;
  const repo = await getRepo();
  const audit = await repo.getAudit(id);
  if (!audit) notFound();
  return (
    <AppShell active="/audits" nav={[{ href: "/audits", label: "Audits" }]}>
      <div className="mb-6">
        <Link href="/audits" className="eyebrow inline-block py-1 hover:text-forest">
          ← All audits
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="display text-2xl text-forest md:text-3xl">{audit.business_name}</h1>
          <StatusPill status={audit.status} />
          <span className="font-mono text-[11px] text-muted">
            {audit.currency} · {audit.language} · v{audit.version}
          </span>
        </div>
      </div>
      <AuditTabs auditId={id} />
      {children}
    </AppShell>
  );
}
