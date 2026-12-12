import { cn } from "@/lib/utils";
import { STATUS_LABEL } from "../apresentacao";
import type { StatusOferta } from "../types";

const ESTILO: Record<StatusOferta, string> = {
  na_fila: "bg-muted text-muted-foreground",
  coletando: "bg-primary/10 text-primary",
  pronta: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  parou: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  falhou: "bg-destructive/10 text-destructive",
  cancelada: "bg-muted text-muted-foreground",
};

export function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold", className)}>{children}</span>;
}

export function StatusPill({ status }: { status: StatusOferta }) {
  return <Pill className={ESTILO[status]}>{STATUS_LABEL[status]}</Pill>;
}

export const PILL_OK = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
export const PILL_AGORA = "bg-primary/10 text-primary";
export const PILL_PARADO = "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300";
