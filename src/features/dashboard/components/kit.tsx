import Link from "next/link";
import type { ReactNode } from "react";

// Peças comuns do Funil e das Respostas no visual novo.

export const chipClass = (active: boolean) =>
  `rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
    active ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
  }`;

export function Chip({ href, active, children, scroll }: { href: string; active: boolean; children: ReactNode; scroll?: boolean }) {
  return (
    <Link href={href} scroll={scroll} className={chipClass(active)} aria-current={active ? "true" : undefined}>
      {children}
    </Link>
  );
}

export function Kpi({ label, value, hint, tone, className = "" }: { label: string; value: string; hint?: ReactNode; tone?: "money"; className?: string }) {
  return (
    <div className={`grid content-start gap-1 rounded-xl border bg-card p-4 ${tone === "money" ? "border-l-4 border-l-money" : ""} ${className}`}>
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="font-heading text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Barra horizontal fina: trilho discreto, ponta arredondada, valor em texto ao lado (nunca só cor).
export function ShareBar({ share, strong }: { share: number; strong?: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted">
      <div className={`h-full rounded-full ${strong ? "bg-primary" : "bg-primary/55"}`} style={{ width: `${Math.min(100, share * 100)}%` }} />
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-warning-border bg-warning-surface p-3 text-sm text-warning">{children}</p>;
}

export function Panel({ title, description, actions, children, id }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="grid scroll-mt-20 gap-4 rounded-xl border bg-card p-5">
      <div className="grid gap-2">
        <div>
          <h3 className="font-heading text-lg font-bold">{title}</h3>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}
