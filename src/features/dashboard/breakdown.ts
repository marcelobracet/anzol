import type { Step } from "@/features/steps/schema";
import { buildFunnel, type EventCount } from "./funnel";

export const CUTS = {
  device: { label: "Dispositivo", purchaseKey: null },
  country: { label: "País", purchaseKey: null },
  ab_variant: { label: "Variante A/B", purchaseKey: null },
  utm_source: { label: "Origem", purchaseKey: "utm_source" },
  utm_campaign: { label: "Campanha", purchaseKey: "utm_campaign" },
  utm_content: { label: "Anúncio", purchaseKey: "utm_content" },
} as const;
export type Cut = keyof typeof CUTS;

export function parseCut(value: unknown): Cut | null {
  return typeof value === "string" && value in CUTS ? (value as Cut) : null;
}

export type Segment = { cut: Cut; value: string };

// Grupo escolhido na URL (?cut=&seg=). seg vazio é o grupo "não informado".
export function parseSegment(params: Record<string, string | string[] | undefined>): Segment | null {
  const cut = parseCut(params.cut);
  if (!cut || typeof params.seg !== "string" || params.seg === "__outros") return null;
  return { cut, value: params.seg.slice(0, 200) };
}

export type BreakdownCount = EventCount & { value: string };
export type BreakdownRow = {
  value: string;
  label: string;
  visitors: number;
  leads: number;
  checkouts: number;
  checkoutRate: number;
  purchases: number | null; // null: a compra não carrega esse corte
};

const DEVICE_LABELS: Record<string, string> = { mobile: "Celular", tablet: "Tablet", desktop: "Computador" };
const MAX_ROWS = 12;

// Rótulo legível. As UTMs da Meta vêm como "nome|id": mostra o nome.
export function cutLabel(cut: Cut, value: string): string {
  if (!value) return cut === "ab_variant" ? "Sem teste" : "Não informado";
  if (cut === "device") return DEVICE_LABELS[value] ?? value;
  if (cut === "ab_variant") return `Variante ${value}`;
  if (cut === "utm_campaign" || cut === "utm_content") return value.split("|")[0] || value;
  return value;
}

// Uma linha por valor do corte, com o resumo do funil de cada grupo. Os menores somam em "Outros".
export function buildBreakdown(
  cut: Cut,
  steps: Step[],
  counts: BreakdownCount[],
  purchasesByValue: Map<string, number> | null,
): BreakdownRow[] {
  const groups = new Map<string, EventCount[]>();
  for (const { value, ...count } of counts) groups.set(value, [...(groups.get(value) ?? []), count]);

  const rows = [...groups].map(([value, group]): BreakdownRow => {
    const purchases = purchasesByValue ? (purchasesByValue.get(value) ?? 0) : null;
    const { summary } = buildFunnel(steps, group, { count: purchases ?? 0 });
    return {
      value,
      label: cutLabel(cut, value),
      visitors: summary.visitors,
      leads: summary.leads,
      checkouts: summary.checkouts,
      checkoutRate: summary.visitors > 0 ? summary.checkouts / summary.visitors : 0,
      purchases,
    };
  });
  rows.sort((a, b) => b.visitors - a.visitors || a.label.localeCompare(b.label));
  if (rows.length <= MAX_ROWS) return rows;

  const rest = rows.slice(MAX_ROWS - 1);
  const sum = (pick: (r: BreakdownRow) => number) => rest.reduce((total, r) => total + pick(r), 0);
  const visitors = sum((r) => r.visitors);
  const checkouts = sum((r) => r.checkouts);
  return [
    ...rows.slice(0, MAX_ROWS - 1),
    {
      value: "__outros",
      label: `Outros (${rest.length})`,
      visitors,
      leads: sum((r) => r.leads),
      checkouts,
      checkoutRate: visitors > 0 ? checkouts / visitors : 0,
      purchases: purchasesByValue ? sum((r) => r.purchases ?? 0) : null,
    },
  ];
}
