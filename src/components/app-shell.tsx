import Link from "next/link";
import type { ReactNode } from "react";
import { brand } from "@/config/brand";

export function Wordmark({ compact = false, href = "/audits" }: { compact?: boolean; href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-baseline gap-2 py-2 text-forest">
      <span className="display text-[17px] font-semibold tracking-[-0.02em]">{brand.company}</span>
      <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-muted group-hover:text-leaf-ink transition-colors max-[420px]:hidden">{brand.product}</span>
      {!compact && <span className="ml-1 hidden h-1.5 w-1.5 rounded-full bg-lime md:inline-block" aria-hidden />}
    </Link>
  );
}

export function AppShell({
  children,
  nav,
  active,
  actions,
}: {
  children: ReactNode;
  nav?: { href: string; label: string }[];
  active?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 border-b border-line bg-ivory/85 backdrop-blur-md">
        <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-1 md:px-6">
          <div className="flex min-w-0 items-center gap-3 sm:gap-6">
            <Wordmark />
            {nav && (
              <nav className="flex min-w-0 items-center gap-1 overflow-x-auto" aria-label="Main">
                {nav.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] transition-colors ${
                      active === n.href ? "bg-forest text-ivory" : "text-muted hover:bg-forest/5 hover:text-forest"
                    }`}
                  >
                    {n.label}
                  </Link>
                ))}
              </nav>
            )}
          </div>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-8 md:px-6">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-10 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-5 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
          <span>{brand.wordmark} · private operator tool</span>
          <span>{brand.tagline}</span>
        </div>
      </footer>
    </div>
  );
}
