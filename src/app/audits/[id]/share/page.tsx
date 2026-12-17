import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { getRepo } from "@/lib/server";
import { Badge, Button, Card, SectionTitle } from "@/components/ui/kit";
import { createShareAction, revokeShareAction } from "../../actions";
import { CopyField } from "./copy-field";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const repo = await getRepo();
  const audit = await repo.getAudit(id);
  if (!audit) notFound();
  const [report, shares] = await Promise.all([repo.getReport(id), repo.listShares(id)]);
  const lastToken = (await cookies()).get(`audit_last_share_${id}`)?.value;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3300";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <SectionTitle
        eyebrow="Sharing"
        title="One private, revocable link"
        sub="Customers need no account. The token is shown once and stored only as a hash - revoke any link at any time, and set an expiry for extra safety."
        right={<Badge tone={report?.approved_at ? "leaf" : "amber"}>{report?.approved_at ? "report approved" : "approval required"}</Badge>}
      />

      {!report?.approved_at ? (
        <Card className="p-8 text-sm text-muted">Approve the report first on the Report tab. Sharing an unapproved report is refused server-side.</Card>
      ) : (
        <Card className="p-5 md:p-6">
          <form action={createShareAction.bind(null, id)} className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="eyebrow">Label (optional)</span>
              <input name="label" placeholder="Acme - first meeting" className="mt-1.5 h-10 w-64 rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-forest" />
            </label>
            <label className="block">
              <span className="eyebrow">Expires after</span>
              <select name="expiresDays" defaultValue="0" className="mt-1.5 h-10 rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-forest">
                <option value="0">never</option>
                <option value="7">7 days</option>
                <option value="30">30 days</option>
                <option value="90">90 days</option>
              </select>
            </label>
            <Button type="submit">Create share link</Button>
          </form>
          {lastToken && (
            <div className="mt-5 rounded-lg border border-lime bg-lime/15 p-4">
              <div className="text-[13px] font-medium text-forest">New link created - copy it now, it will not be shown again:</div>
              <CopyField value={`${appUrl}/r/${lastToken}`} />
            </div>
          )}
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="border-b border-line px-5 py-3"><div className="eyebrow">Existing links</div></div>
        {shares.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">No links yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {shares.map((s) => {
              const active = !s.revoked_at && (!s.expires_at || new Date(s.expires_at) > new Date());
              return (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium text-charcoal">{s.label ?? "Untitled link"}</span>
                      <Badge tone={active ? "leaf" : "neutral"}>{s.revoked_at ? "revoked" : s.expires_at && new Date(s.expires_at) < new Date() ? "expired" : "active"}</Badge>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">
                      created {new Date(s.created_at).toLocaleDateString()} · {s.view_count} views
                      {s.last_viewed_at ? ` · last ${new Date(s.last_viewed_at).toLocaleDateString()}` : ""}
                      {s.expires_at ? ` · expires ${new Date(s.expires_at).toLocaleDateString()}` : ""}
                    </div>
                  </div>
                  {active && (
                    <form action={revokeShareAction.bind(null, id, s.id)}>
                      <Button type="submit" variant="danger" size="sm">Revoke</Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
