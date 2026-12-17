/**
 * Supabase Auth for the operator (production path).
 *
 * Used only when NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY are set.
 * The operator signs in with their OLTRIAN Supabase account; authorization is the
 * audit_operators allowlist (checked server-side), never just a valid session.
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export async function createSupabaseServerClient() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (toSet: { name: string; value: string; options?: Record<string, unknown> }[]) => {
        try {
          for (const c of toSet) jar.set(c.name, c.value, c.options as never);
        } catch {
          // called from a Server Component: cookies are read-only, refresh happens in actions/routes
        }
      },
    },
  });
}

/** The signed-in Supabase user, if any. */
export async function supabaseUser() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  return data.user ?? null;
}

/** Is this Supabase user an AUDIT operator? Reads the allowlist via RLS. */
export async function isSupabaseOperator(): Promise<boolean> {
  const user = await supabaseUser();
  if (!user) return false;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("audit_operators").select("user_id").eq("user_id", user.id).maybeSingle();
  return Boolean(data);
}
