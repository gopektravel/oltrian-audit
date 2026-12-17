import type { ReactNode, ButtonHTMLAttributes, AnchorHTMLAttributes } from "react";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

// ---------------------------------------------------------------- Button

type Variant = "primary" | "outline" | "ghost" | "lime" | "danger";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary: "bg-forest text-ivory hover:bg-forest-soft border border-transparent",
  lime: "bg-lime text-forest hover:brightness-95 border border-transparent",
  outline: "border border-line text-charcoal hover:border-forest hover:text-forest bg-paper",
  ghost: "text-muted hover:text-forest border border-transparent",
  danger: "border border-rust/30 text-rust hover:bg-rust/5",
};
const sizeClass: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-[15px]",
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none",
        variantClass[variant],
        sizeClass[size],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function ButtonLink({
  variant = "primary",
  size = "md",
  className,
  children,
  ...rest
}: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return (
    <a
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors",
        variantClass[variant],
        sizeClass[size],
        className,
      )}
      {...rest}
    >
      {children}
    </a>
  );
}

// ---------------------------------------------------------------- Badge

export function Badge({
  children,
  tone = "neutral",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "forest" | "lime" | "leaf" | "amber" | "rust" | "sky" | "outline";
  className?: string;
  title?: string;
}) {
  const tones: Record<string, string> = {
    neutral: "bg-ivory text-muted border-line",
    outline: "bg-transparent text-muted border-line",
    forest: "bg-forest/8 text-forest border-forest/15",
    lime: "bg-lime/50 text-forest border-lime",
    leaf: "bg-leaf/10 text-leaf-ink border-leaf/30",
    amber: "bg-amber/10 text-amber border-amber/25",
    rust: "bg-rust/8 text-rust border-rust/25",
    sky: "bg-sky/10 text-sky border-sky/25",
  };
  return (
    <span title={title} className={cx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide", tones[tone], className)}>
      {children}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const map: Record<string, { tone: "rust" | "amber" | "sky" | "neutral" | "leaf"; label: string }> = {
    critical: { tone: "rust", label: "critical" },
    high: { tone: "amber", label: "high" },
    medium: { tone: "sky", label: "medium" },
    low: { tone: "neutral", label: "low" },
    info: { tone: "neutral", label: "info" },
    strength: { tone: "leaf", label: "strength" },
  };
  const m = map[severity] ?? map.info;
  return (
    <Badge tone={m.tone}>
      <span className={`dot dot-${severity}`} aria-hidden />
      {m.label}
    </Badge>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
  const tone = confidence === "verified" ? "leaf" : confidence === "stated" ? "forest" : confidence === "inferred" ? "amber" : confidence === "estimate" ? "sky" : "neutral";
  return (
    <Badge tone={tone as "leaf" | "forest" | "amber" | "sky" | "neutral"} title={`Confidence: ${confidence}`}>
      {confidence}
    </Badge>
  );
}

// ---------------------------------------------------------------- Layout cards

export function Card({ children, className, ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-[var(--radius-card)] border border-line bg-paper shadow-[var(--shadow-card)]", className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  sub,
  right,
  id,
}: {
  eyebrow?: string;
  title: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  id?: string;
}) {
  return (
    <header id={id} className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h2 className="display text-2xl md:text-[28px] leading-tight text-forest">{title}</h2>
        {sub && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{sub}</p>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </header>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center justify-center gap-3 px-8 py-16 text-center">
      <div className="h-10 w-10 rounded-full border border-line bg-ivory flex items-center justify-center">
        <span className="block h-2 w-2 rounded-full bg-leaf" />
      </div>
      <h3 className="display text-lg text-forest">{title}</h3>
      {body && <p className="max-w-md text-sm leading-relaxed text-muted">{body}</p>}
      {action}
    </Card>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "forest" | "leaf" | "amber" | "rust";
}) {
  const color = tone === "leaf" ? "text-leaf-ink" : tone === "amber" ? "text-amber" : tone === "rust" ? "text-rust" : "text-forest";
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div className={cx("display mt-1 text-[26px] leading-none tabular-nums", color)}>{value}</div>
      {hint && <div className="mt-1.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function ProgressBar({ value, label, className }: { value: number; label?: string; className?: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  return (
    <div className={className}>
      {label && (
        <div className="mb-1.5 flex justify-between text-xs text-muted">
          <span>{label}</span>
          <span className="tabular-nums">{pct}%</span>
        </div>
      )}
      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? "progress"} className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className="h-full rounded-full bg-forest transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const map: Record<string, { tone: "neutral" | "forest" | "lime" | "leaf" | "amber" | "rust" | "sky"; label: string }> = {
    draft: { tone: "neutral", label: "Draft" },
    queued: { tone: "sky", label: "Queued" },
    researching: { tone: "sky", label: "Researching" },
    awaiting_answers: { tone: "amber", label: "Awaiting answers" },
    analyzing: { tone: "sky", label: "Analyzing" },
    reviewing: { tone: "sky", label: "Reviewing" },
    ready: { tone: "leaf", label: "Ready" },
    shared: { tone: "lime", label: "Shared" },
    failed: { tone: "rust", label: "Failed" },
    archived: { tone: "neutral", label: "Archived" },
    running: { tone: "sky", label: "Running" },
    succeeded: { tone: "leaf", label: "Succeeded" },
    pending: { tone: "neutral", label: "Pending" },
    done: { tone: "leaf", label: "Done" },
    skipped: { tone: "neutral", label: "Skipped" },
  };
  const m = map[status] ?? { tone: "neutral" as const, label: status };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function Meta({ label, value }: { label: string; value?: ReactNode }) {
  return (
    <div>
      <dt className="eyebrow">{label}</dt>
      <dd className="mt-1 text-sm text-charcoal">{value ?? <span className="text-muted">unknown</span>}</dd>
    </div>
  );
}

export function Accordion({ items }: { items: { summary: ReactNode; children: ReactNode; open?: boolean }[] }) {
  return (
    <div className="divide-y divide-line rounded-[var(--radius-card)] border border-line bg-paper">
      {items.map((it, i) => (
        <details key={i} open={it.open} className="group px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-charcoal hover:text-forest">
            {it.summary}
            <span className="text-muted transition-transform group-open:rotate-45" aria-hidden>+</span>
          </summary>
          <div className="pt-3">{it.children}</div>
        </details>
      ))}
    </div>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cx("border-line", className)} />;
}
