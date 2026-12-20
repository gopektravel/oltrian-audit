"use client";

import { useActionState } from "react";
import { Button, Card } from "@/components/ui/kit";
import { createAuditAction, type CreateAuditState } from "../actions";

const field = "mt-1.5 h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-charcoal outline-none transition-colors focus:border-forest";
const label = "eyebrow";

const CURRENCIES = ["EUR", "USD", "GBP", "AUD", "CAD", "CHF", "SEK", "NOK", "DKK", "PLN", "INR", "BRL", "MXN", "ZAR", "JPY", "AED", "SGD", "NZD"];
const LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["nl", "Dutch"],
  ["fr", "French"],
  ["de", "German"],
  ["es", "Spanish"],
  ["it", "Italian"],
  ["pt", "Portuguese"],
  ["pl", "Polish"],
  ["da", "Danish"],
  ["sv", "Swedish"],
  ["no", "Norwegian"],
  ["fi", "Finnish"],
];

export function NewAuditForm({
  prefill,
  scoutCompany,
}: {
  prefill?: { businessName?: string; websiteUrl?: string; location?: string; country?: string; industry?: string };
  scoutCompany?: string;
}) {
  const [state, formAction, pending] = useActionState<CreateAuditState, FormData>(createAuditAction, {});
  return (
    <Card className="mt-8 p-6 md:p-8">
      <form action={formAction} className="space-y-5">
        {scoutCompany && <input type="hidden" name="scoutCompany" value={scoutCompany} />}
        {scoutCompany && (
          <div className="flex items-center gap-2 rounded-lg border border-lime bg-lime/15 px-3 py-2 text-[13px] text-forest">
            <span className="font-mono text-[10px] uppercase tracking-wider">SCOUT</span>
            Prefilled from prospect <strong>{scoutCompany}</strong>
          </div>
        )}
        <label className="block">
          <span className={label}>Business name *</span>
          <input name="businessName" autoFocus defaultValue={prefill?.businessName} placeholder="Acme Plumbing (or leave empty with a Maps link)" className={field} />
        </label>
        <label className="block">
          <span className={label}>Website</span>
          <input name="websiteUrl" inputMode="url" defaultValue={prefill?.websiteUrl} placeholder="acme.be (optional - we normalise it)" className={field} />
        </label>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className={label}>Google Maps URL</span>
            <input name="mapsUrl" inputMode="url" placeholder="https://maps.app.goo.gl/…" className={field} />
          </label>
          <label className="block">
            <span className={label}>Industry</span>
            <input name="industry" defaultValue={prefill?.industry} placeholder="auto-detected if empty" className={field} />
          </label>
        </div>
        <div className="grid gap-5 md:grid-cols-3">
          <label className="block">
            <span className={label}>City / location</span>
            <input name="location" defaultValue={prefill?.location} placeholder="Ghent" className={field} />
          </label>
          <label className="block">
            <span className={label}>Country</span>
            <input name="country" defaultValue={prefill?.country} placeholder="Belgium" className={field} />
          </label>
          <label className="block">
            <span className={label}>Language</span>
            <select name="language" defaultValue="en" className={field}>
              {LANGUAGES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          <label className="block">
            <span className={label}>Currency</span>
            <select name="currency" defaultValue="EUR" className={field}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-3 self-end rounded-lg border border-line bg-ivory/50 px-3 py-2.5">
            <input type="checkbox" name="startResearch" defaultChecked className="h-5 w-5 accent-[#153d2e]" />
            <span className="text-sm text-charcoal">
              Start research now <span className="text-muted">(coordinator must be running)</span>
            </span>
          </label>
        </div>
        {state.error && (
          <p role="alert" className="text-[13px] text-rust">
            {state.error}
          </p>
        )}
        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" disabled={pending} size="lg">
            {pending ? "Creating…" : "Create audit"}
          </Button>
          <span className="text-xs text-muted">You can edit every detected field afterwards.</span>
        </div>
      </form>
    </Card>
  );
}
