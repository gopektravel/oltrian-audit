import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isOperator } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/supabase/server";
import { Wordmark } from "@/components/app-shell";
import { Button } from "@/components/ui/kit";
import { loginAction, supabaseLoginAction } from "./actions";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const params = await searchParams;
  if (params.error !== "1" && (await isOperator())) redirect(params.next ?? "/audits");
  const supabaseMode = supabaseConfigured();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 md:px-6">
        <Wordmark href="/login" />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-24">
        <div className="w-full max-w-sm">
          <div className="eyebrow mb-3">Private operator access</div>
          <h1 className="display text-3xl leading-tight text-forest">
            The audit desk<span className="serif-accent text-leaf-ink">.</span>
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            One operator: the person who researches, presents and shares business audits. Customers never sign in - they receive a private report link.
          </p>
          <form action={supabaseMode ? supabaseLoginAction : loginAction} className="mt-8 space-y-4">
            <input type="hidden" name="next" value={params.next ?? "/audits"} />
            {supabaseMode ? (
              <>
                <label className="block">
                  <span className="eyebrow">Email</span>
                  <input name="email" type="email" required autoFocus autoComplete="email" className="mt-2 h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-charcoal outline-none transition-colors focus:border-forest" placeholder="you@oltrian.com" />
                </label>
                <label className="block">
                  <span className="eyebrow">Password</span>
                  <input name="password" type="password" required autoComplete="current-password" className="mt-2 h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-charcoal outline-none transition-colors focus:border-forest" placeholder="••••••••••••" />
                </label>
              </>
            ) : (
              <label className="block">
                <span className="eyebrow">Operator token</span>
                <input name="token" type="password" required autoFocus autoComplete="current-password" className="mt-2 h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-charcoal outline-none transition-colors focus:border-forest" placeholder="••••••••••••" />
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
          <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
            access is enforced server-side · reports are shared by link only
          </p>
        </div>
      </main>
    </div>
  );
}
