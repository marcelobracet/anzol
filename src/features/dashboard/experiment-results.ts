import type { Step } from "@/features/steps/schema";
import { chanceToBeBest, verdict, type Verdict } from "./flow";
import { buildFunnel, type EventCount } from "./funnel";

// Painel do experimento: variantes lado a lado, do quiz à compra e ao upsell.
export type VariantPurchase = { productId: string | null; amount: number | null; currency: string | null };

export type VariantInput = {
  key: string;
  label: string;
  versionNumber: number | null;
  steps: Step[];
  counts: EventCount[];
  purchases: VariantPurchase[];
  mainProductIds: string[]; // produtos das ofertas da versão; o resto é upsell
};

export type VariantResult = {
  key: string;
  label: string;
  versionNumber: number | null;
  visitors: number;
  completed: number; // viram a última etapa do quiz
  checkouts: number;
  sales: number; // compras do produto principal
  upsells: number;
  revenue: { currency: string; amount: number }[];
  revenuePerVisitor: { currency: string; amount: number } | null; // só com uma moeda
  conversion: number;
  upsellRate: number;
  chance: number;
};

export type ExperimentResults = { variants: VariantResult[]; metric: "compra" | "checkout"; verdict: Verdict };

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0);

export function buildExperimentResults(inputs: VariantInput[], days: number): ExperimentResults {
  const base = inputs.map((input) => {
    const funnel = buildFunnel(input.steps, input.counts, { count: 0 });
    const main = new Set(input.mainProductIds);
    // Sem produto ligado às ofertas, toda compra conta como principal.
    const isMain = (p: VariantPurchase) => main.size === 0 || (p.productId !== null && main.has(p.productId));
    const sales = input.purchases.filter(isMain).length;
    const upsells = input.purchases.length - sales;
    const revenue = new Map<string, number>();
    for (const p of input.purchases) {
      if (p.currency && p.amount != null) revenue.set(p.currency, (revenue.get(p.currency) ?? 0) + p.amount);
    }
    const lastStep = input.steps.at(-1);
    const completed = lastStep ? (funnel.rows.find((r) => r.key === lastStep.id)?.sessions ?? 0) : 0;
    const visitors = funnel.summary.visitors;
    const revenueList = [...revenue].map(([currency, amount]) => ({ currency, amount }));
    return {
      key: input.key,
      label: input.label,
      versionNumber: input.versionNumber,
      visitors,
      completed,
      checkouts: funnel.summary.checkouts,
      sales,
      upsells,
      revenue: revenueList,
      revenuePerVisitor: revenueList.length === 1 && visitors > 0 ? { currency: revenueList[0].currency, amount: revenueList[0].amount / visitors } : null,
      upsellRate: ratio(upsells, sales),
    };
  });

  // Sem vendas ainda, compara pelo clique no checkout.
  const metric = base.some((v) => v.sales > 0) ? "compra" : "checkout";
  const arms = base.map((v) => ({ successes: metric === "compra" ? v.sales : v.checkouts, trials: v.visitors }));
  const chances = chanceToBeBest(arms);
  const total = arms.reduce((s, a) => s + a.successes, 0);
  return {
    metric,
    variants: base.map((v, i) => ({ ...v, conversion: ratio(arms[i].successes, v.visitors), chance: chances[i] ?? 0 })),
    verdict: verdict(base.map((v) => v.key), chances, days, total),
  };
}
