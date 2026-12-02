import { describe, expect, it } from "vitest";
import type { Step } from "@/features/steps/schema";
import { buildExperimentResults, type VariantInput } from "./experiment-results";

const steps = [{ id: "s_one" }, { id: "s_two" }].map((s) => ({ ...s, name: s.id })) as unknown as Step[];
const counts = (start: number, end: number, checkouts: number) => [
  { type: "step_view", stepId: "s_one", sessions: start },
  { type: "step_view", stepId: "s_two", sessions: end },
  { type: "checkout_click", stepId: null, sessions: checkouts },
];
const sale = (productId: string, amount = 100) => ({ productId, amount, currency: "BRL" });

const variant = (key: string, patch: Partial<VariantInput>): VariantInput => ({
  key,
  label: key,
  versionNumber: 1,
  steps,
  counts: counts(100, 50, 10),
  purchases: [],
  mainProductIds: ["main"],
  ...patch,
});

describe("buildExperimentResults", () => {
  it("separa venda principal de upsell e soma a receita", () => {
    const r = buildExperimentResults([variant("A", { purchases: [sale("main"), sale("main"), sale("up", 50)] }), variant("B", {})], 10);
    const a = r.variants[0];
    expect(a).toMatchObject({ visitors: 100, completed: 50, checkouts: 10, sales: 2, upsells: 1, upsellRate: 0.5, conversion: 0.02 });
    expect(a.revenue).toEqual([{ currency: "BRL", amount: 250 }]);
    expect(a.revenuePerVisitor).toEqual({ currency: "BRL", amount: 2.5 });
    expect(r.metric).toBe("compra");
  });

  it("sem produto ligado às ofertas, toda compra é principal", () => {
    const r = buildExperimentResults([variant("A", { mainProductIds: [], purchases: [sale("x"), sale("y")] })], 10);
    expect(r.variants[0]).toMatchObject({ sales: 2, upsells: 0 });
  });

  it("sem vendas compara pelo checkout e aponta a vencedora", () => {
    const r = buildExperimentResults([variant("A", { counts: counts(1000, 500, 200) }), variant("B", { counts: counts(1000, 500, 100) })], 10);
    expect(r.metric).toBe("checkout");
    expect(r.variants[0].chance).toBeGreaterThan(0.95);
    expect(r.verdict).toEqual({ kind: "winner", key: "A" });
  });

  it("receita por visitante some com mais de uma moeda", () => {
    const r = buildExperimentResults([variant("A", { purchases: [sale("main"), { productId: "main", amount: 10, currency: "USD" }] })], 10);
    expect(r.variants[0].revenuePerVisitor).toBeNull();
  });
});
