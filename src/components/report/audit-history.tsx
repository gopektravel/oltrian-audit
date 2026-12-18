/**
 * Historical comparison view: two audits of the same business side by side.
 * Server component - pure data from compare.ts, no client state.
 */

import Link from "next/link";
import type { CustomerReport } from "@/report/customer";
import { compareReports, compareSpecialistScores } from "@/report/compare";

export function AuditHistory({ previous, current, previousId, currentId }: { previous: CustomerReport; current: CustomerReport; previousId: string; currentId: string }) {
  const cmp = compareReports(previous, current);
  const scores = compareSpecialistScores(previous, current);
  return (
    <div className="space-y-6">
      <header>
        <div className="eyebrow">History</div>
        <h1 className="display mt-2 text-3xl text-forest">{cmp.businessName}: what changed</h1>
        <p className="mt-2 text-sm text-muted">
          <Link href={`/present/${previousId}`} className="underline hover:text-forest">{cmp.previousDate.slice(0, 10)}</Link>
          {" → "}
          <Link href={`/present/${currentId}`} className="underline hover:text-forest">{cmp.currentDate.slice(0, 10)}</Link>
          {" · "}
          {cmp.improvedCount} improved · {cmp.regressedCount} regressed
        </p>
      </header>

      {cmp.rows.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-line bg-paper p-6 text-sm text-muted">The two audits share no measured metric yet.</p>
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-paper">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left font-mono text-[10px] uppercase tracking-wider text-muted">
                <th className="px-5 py-2 font-normal">Metric</th>
                <th className="px-3 py-2 font-normal">Before</th>
                <th className="px-3 py-2 font-normal">After</th>
                <th className="px-3 py-2 font-normal">Change</th>
              </tr>
            </thead>
            <tbody>
              {cmp.rows.map((r) => (
                <tr key={r.metric} className="border-b border-line/60 last:border-0">
                  <td className="px-5 py-2 text-charcoal">{r.metric}</td>
                  <td className="px-3 py-2 tabular-nums text-muted">{r.before}</td>
                  <td className="px-3 py-2 tabular-nums text-charcoal">{r.after}</td>
                  <td className={`px-3 py-2 ${r.direction === "flat" ? "text-muted" : r.improved ? "text-leaf-ink" : "text-rust"}`}>
                    {r.direction === "flat" ? "no change" : `${r.direction === "up" ? "▲" : "▼"} ${r.improved ? "improved" : "worse"}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {scores.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-5">
          {scores.map((s) => (
            <div key={s.specialist} className="rounded-[var(--radius-card)] border border-line bg-paper p-4">
              <div className="eyebrow">{s.specialist}</div>
              <div className="display mt-1 text-xl text-forest">{s.after}<span className="text-sm text-muted">/100</span></div>
              <div className={`text-[11px] ${s.after === s.before ? "text-muted" : s.after > s.before ? "text-leaf-ink" : "text-rust"}`}>
                {s.after === s.before ? "unchanged" : `${s.after > s.before ? "+" : ""}${s.after - s.before} vs ${s.before}`}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
