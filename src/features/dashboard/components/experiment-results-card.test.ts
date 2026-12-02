import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExperimentResultsCard } from "./experiment-results-card";

describe("ExperimentResultsCard", () => {
  it("mostra variantes lado a lado com upsell e vencedora", () => {
    const v = (key: string, chance: number) => ({
      key, label: `Var ${key}`, versionNumber: 3, visitors: 100, completed: 50, checkouts: 10, sales: 4, upsells: 1,
      revenue: [{ currency: "BRL", amount: 400 }], revenuePerVisitor: { currency: "BRL", amount: 4 }, conversion: 0.04, upsellRate: 0.25, chance,
    });
    const html = renderToStaticMarkup(
      createElement(ExperimentResultsCard, { results: { metric: "compra", variants: [v("A", 0.97), v("B", 0.03)], verdict: { kind: "winner", key: "A" } } }),
    );
    expect(html).toContain("A · Var A");
    expect(html).toContain("1 · 25.0% das vendas");
    expect(html).toContain("97.0%");
    expect(html).toContain("Variante A venceu");
  });
});
