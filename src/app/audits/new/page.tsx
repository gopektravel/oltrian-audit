import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isOperator } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";
import { NewAuditForm } from "./new-audit-form";

export const metadata: Metadata = { title: "New audit" };

export default async function NewAuditPage() {
  if (!(await isOperator())) redirect("/login?next=/audits/new");
  return (
    <AppShell active="/audits" nav={[{ href: "/audits", label: "Audits" }]}>
      <div className="mx-auto max-w-2xl">
        <div className="eyebrow mb-2">
          <Link href="/audits" className="hover:text-forest">
            ← All audits
          </Link>
        </div>
        <h1 className="display text-3xl text-forest md:text-4xl">Who are we auditing?</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          Only a business name is required. Add a website or Google Maps link to let the research go deeper, and correct anything we detect later.
        </p>
        <NewAuditForm />
      </div>
    </AppShell>
  );
}
