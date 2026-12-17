/** Only allow redirects back into the app's own routes (no //host tricks). */
export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/audits";
  if (!next.startsWith("/") || next.startsWith("//") || next.includes("://") || next.includes("\\")) return "/audits";
  return next;
}
