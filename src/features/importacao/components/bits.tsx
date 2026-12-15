import Link from "next/link";
import { cn } from "@/lib/utils";
import { PILL_AGORA, PILL_OK, PILL_PARADO, Pill } from "@/features/ofertas/components/pill";
import { PASSOS, STATUS_LABEL, type Marca } from "../apresentacao";
import type { StatusCaptura } from "../fila";

export const BTN = "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] border bg-background px-4 text-sm font-semibold transition-colors hover:bg-muted disabled:opacity-60";
export const BTN_PRI = "inline-flex h-11 items-center justify-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60";
export const INPUT = "h-11 w-full rounded-[10px] border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const PANEL = "grid gap-4 rounded-2xl border bg-card p-5";

const MARCA_ESTILO: Record<Marca["tipo"], string> = {
  img: "bg-primary/10 text-primary",
  trocar: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  sem: "bg-destructive/10 text-destructive",
};

export function MarcaTag({ marca }: { marca: Marca }) {
  return <span title={marca.texto} className={cn("rounded-md px-1.5 py-px font-mono text-[11px] font-semibold", MARCA_ESTILO[marca.tipo])}>{marca.rotulo}</span>;
}

const STATUS_ESTILO: Record<StatusCaptura, string> = {
  na_fila: "bg-muted text-muted-foreground",
  capturando: PILL_AGORA,
  pronta: PILL_OK,
  parou_no_limite: PILL_PARADO,
  falhou: "bg-destructive/10 text-destructive",
  cancelada: "bg-muted text-muted-foreground",
};
export function StatusCapturaPill({ status, rotulo }: { status: StatusCaptura; rotulo?: string }) {
  return <Pill className={STATUS_ESTILO[status]}>{rotulo ?? STATUS_LABEL[status]}</Pill>;
}

/** 1 Link · 2 Captura · 3 Resultado · 4 Rascunho. `atual` 1 a 4; os anteriores aparecem como feitos. */
export function Passos({ atual }: { atual: number }) {
  return (
    <ol aria-label="Etapas da importação" className="m-0 flex list-none flex-wrap items-center gap-2 p-0 text-sm">
      {PASSOS.map((nome, i) => {
        const n = i + 1;
        const feito = n < atual;
        const ativo = n === atual;
        return (
          <li key={nome} className="flex items-center gap-2" aria-current={ativo ? "step" : undefined}>
            {i > 0 && <span aria-hidden="true" className="hidden h-px w-6 bg-border sm:block" />}
            <span
              aria-hidden="true"
              className={cn(
                "flex size-[22px] items-center justify-center rounded-full text-xs font-bold",
                feito ? "bg-emerald-700 text-white" : ativo ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {feito ? "✓" : n}
            </span>
            <span className={cn(ativo ? "font-semibold" : feito ? "font-medium" : "font-medium text-muted-foreground")}>
              {nome}
              <span className="sr-only">{feito ? " (feito)" : ativo ? " (etapa atual)" : ""}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function Cabecalho({ atual, children }: { atual: number; children?: React.ReactNode }) {
  return (
    <div className="border-b bg-card">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-8">
        <nav aria-label="Caminho" className="text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground">Quizzes</Link> / Importar funil
        </nav>
        <span className="grow" />
        {children}
        <Passos atual={atual} />
      </div>
    </div>
  );
}

export function Numero({ rotulo, valor, dica }: { rotulo: string; valor: React.ReactNode; dica?: string }) {
  return (
    <div className="grid gap-1 rounded-2xl border bg-card p-4">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{rotulo}</span>
      <span className="font-heading text-3xl font-bold tabular-nums">{valor}</span>
      {dica && <span className="text-xs text-muted-foreground">{dica}</span>}
    </div>
  );
}

export function Aviso({ children, tom = "aviso", role }: { children: React.ReactNode; tom?: "aviso" | "erro" | "info"; role?: "alert" | "status" }) {
  const estilo =
    tom === "erro"
      ? "border-destructive/30 bg-destructive/5 text-destructive"
      : tom === "info"
        ? "border bg-muted"
        : "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200";
  return (
    <div role={role} className={cn("flex gap-2.5 rounded-xl border px-3.5 py-3 text-sm", estilo)}>
      <span aria-hidden="true" className="mt-0.5 shrink-0">{tom === "info" ? "ℹ" : "⚠"}</span>
      <div className="min-w-0 grow">{children}</div>
    </div>
  );
}
