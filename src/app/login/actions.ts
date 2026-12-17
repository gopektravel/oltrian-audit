"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { OPERATOR_COOKIE, operatorCookieValue, verifyOperatorToken } from "@/lib/auth";

export async function loginAction(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const next = String(formData.get("next") ?? "/audits");
  if (!verifyOperatorToken(token)) {
    redirect(`/login?error=1&next=${encodeURIComponent(next)}`);
  }
  const jar = await cookies();
  jar.set(OPERATOR_COOKIE, operatorCookieValue(token), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  redirect(next.startsWith("/") ? next : "/audits");
}

export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  jar.delete(OPERATOR_COOKIE);
  redirect("/login");
}
