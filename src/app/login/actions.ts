"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OPERATOR_COOKIE, operatorCookieValue, verifyOperatorToken } from "@/lib/auth";
import { safeNextPath } from "@/lib/nav";

// Simple in-memory throttle (per process) against token brute force.
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function throttled(key = "login"): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.first > WINDOW_MS) {
    attempts.set(key, { count: 1, first: now });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

export async function loginAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? "/audits"));
  if (throttled()) {
    redirect(`/login?error=2&next=${encodeURIComponent(next)}`);
  }
  if (!verifyOperatorToken(token)) {
    redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  }
  attempts.clear();
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, operatorCookieValue(token), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  redirect(next);
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(OPERATOR_COOKIE);
  redirect("/login");
}
