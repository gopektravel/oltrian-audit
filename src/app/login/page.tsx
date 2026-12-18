import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOperator } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/server";
import { Wordmark } from "@/components/app-shell";
import { Button } from "@/components/ui/kit";
import { loginAction, supabaseLoginAction } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

const field =
  "mt-2 h-12 w-full rounded-xl border border-line bg-paper px-4 text-[15px] text-charcoal outline-none transition-colors placeholder:text-muted/50 focus:border-forest";

const STAGES = ["Research", "Five specialists", "Synthesis", "Adversarial review", "Financial engine", "One report"];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  if (params.error !== "1" && (await isOperator())) redirect(params.next ?? "/audits");
  const supabaseMode = supabaseConfigured();
  return (
    <div className="grid min-h-screen md:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-forest p-12 text-ivory md:flex">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-lime/10 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-leaf/10 blur-3xl" />
        <div className="relative flex items-baseline gap-2">
          <span className="display text-[17px] font-semibold tracking-[-0.02em]">OLTRIAN</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-ivory/50">AUDIT</span>
        </div>
        <div className="relative reveal">
          <h1 className="display text-5xl leading-[1.05] lg:text-6xl">
            The audit desk<span className="serif-accent text-lime">.</span>
          </h1>
          <p className="mt-6 max-w-sm text-[15px] leading-relaxed text-ivory/60">
            An autonomous AI business consultant. Research, five specialists, one strategy report.
          </p>
        </div>
        <ol className="relative space-y-2.5 font-mono text-[10px] uppercase tracking-[0.18em] text-ivory/40">
          {STAGES.map((s, i) => (
            <li key={s} className="flex items-center gap-3">
              <span className="tabular-nums text-lime/60">{String(i + 1).padStart(2, "0")}</span>
              <span className="h-px w-4 bg-ivory/20" aria-hidden />
              {s}
            </li>
          ))}
        </ol>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col bg-ivory">
        <header className="flex h-16 items-center px-6 md:hidden">
          <Wordmark href="/login" compact />
        </header>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="reveal w-full max-w-[340px]">
            <h2 className="display text-2xl text-forest">
              Welcome back<span className="serif-accent text-leaf-ink">.</span>
            </h2>
            <form action={supabaseMode ? supabaseLoginAction : loginAction} className="mt-8 space-y-5">
              <input type="hidden" name="next" value={params.next ?? "/audits"} />
              {supabaseMode ? (
                <>
                  <label className="block">
                    <span className="eyebrow">Email</span>
                    <input name="email" type="email" required autoFocus autoComplete="email" className={field} placeholder="you@oltrian.com" />
                  </label>
                  <label className="block">
                    <span className="eyebrow">Password</span>
                    <input name="password" type="password" required autoComplete="current-password" className={field} placeholder="••••••••••••" />
                  </label>
                </>
              ) : (
                <label className="block">
                  <span className="eyebrow">Operator token</span>
                  <input name="token" type="password" required autoFocus autoComplete="current-password" className={`${field} font-mono`} placeholder="••••••••••••" />
                </label>
              )}
              {params.error === "1" && (
                <p role="alert" className="text-[13px] text-rust">
                  {supabaseMode ? "Those credentials were not accepted." : "That token is not valid. Check with the operator configuration."}
                </p>
              )}
              {params.error === "2" && (
                <p role="alert" className="text-[13px] text-rust">
                  Too many attempts. Wait a few minutes and try again.
                </p>
              )}
              {params.error === "3" && (
                <p role="alert" className="text-[13px] text-rust">
                  Signed in, but this account is not an AUDIT operator.
                </p>
              )}
              <Button type="submit" className="w-full" size="lg">
                Enter the audit desk
              </Button>
            </form>
            <p className="mt-10 font-mono text-[10px] uppercase tracking-[0.16em] text-muted/70">
              access enforced server-side · reports by link only
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
