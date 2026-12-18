/**
 * Operator authentication.
 *
 * OLTRIAN deployment: Supabase Auth session cookie, operator allowlist (audit_operators).
 * Local / portable deployment: AUDIT_OPERATOR_TOKEN env (set only on the server) is
 * exchanged for an httpOnly cookie via /login. Never trusted client-side.
 */

import { cookies } from "next/headers";
import { createHash, timingSafeEqual } from "node:crypto";
import { isSupabaseOperator, supabaseConfigured } from "./supabase/server";
import { WORKSPACE_SESSION_COOKIE, isAuditOperator, verifyWorkspaceSession } from "./workspace-session";

export const OPERATOR_COOKIE = "audit_operator";

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Constant-time compare of a submitted token with the configured operator token. */
export function verifyOperatorToken(submitted: string, configured = process.env.AUDIT_OPERATOR_TOKEN): boolean {
  if (!configured || !submitted) return false;
  const a = Buffer.from(tokenHash(submitted));
  const b = Buffer.from(tokenHash(configured));
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Constant-time compare of two hex digests (cookie check). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function operatorCookieValue(token: string): string {
  return tokenHash(token);
}

/** True when the current request carries a valid operator session. */
export async function isOperator(): Promise<boolean> {
  // Local / portable mode: operator token cookie.
  const jar = await cookies();
  const value = jar.get(OPERATOR_COOKIE)?.value;
  const configured = process.env.AUDIT_OPERATOR_TOKEN;
  if (value && configured && safeEqual(value, operatorCookieValue(configured))) return true;
  // Production mode: OLTRIAN Supabase account on the operator allowlist.
  if (supabaseConfigured() && (await isSupabaseOperator())) return true;
  // Single sign-on: the main OLTRIAN app's signed workspace session
  // (oltrian_session on .oltrian.com), verified server-side and restricted
  // to allowlisted founder/admin accounts.
  const ws = jar.get(WORKSPACE_SESSION_COOKIE)?.value;
  if (ws) {
    const session = await verifyWorkspaceSession(ws, process.env.OLTRIAN_DEV_SESSION_SECRET);
    if (isAuditOperator(session)) return true;
  }
  return false;
}

/** Gate a server action / route: throw if not operator. */
export async function requireOperator(): Promise<void> {
  if (!(await isOperator())) throw new Error("unauthorized: operator session required");
}

/** Supabase mode: is this authenticated user an operator? (used when Supabase auth is configured) */
export function supabaseMode(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}
