"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  ["", "Overview"],
  ["questions", "Questions"],
  ["findings", "Findings"],
  ["financials", "Financials"],
  ["evidence", "Evidence"],
  ["report", "Report"],
  ["share", "Share"],
] as const;

/** Audit section tabs. Horizontally scrollable on mobile instead of hidden. */
export function AuditTabs({ auditId }: { auditId: string }) {
  const pathname = usePathname();
  const base = `/audits/${auditId}`;
  return (
    <nav className="seg mb-8 w-full overflow-x-auto md:w-auto" aria-label="Audit sections">
      {TABS.map(([slug, label]) => {
        const href = `${base}${slug ? `/${slug}` : ""}`;
        const active = slug ? pathname === href : pathname === base;
        return (
          <Link key={slug} href={href} data-active={active} aria-current={active ? "page" : undefined} className="shrink-0">
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
