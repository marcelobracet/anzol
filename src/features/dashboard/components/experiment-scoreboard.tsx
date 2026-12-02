import { chanceToBeBest, DECISION, verdict, type FlowLane } from "../flow";

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const money = (r: { currency: string; amount: number }[]) =>
  r.length ? r.map((x) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: x.currency }).format(x.amount)).join(" · ") : "—";

// Placar do teste A/B: mesma regra de decisão do desenho (≥95% de chance e 7 dias).
export function ExperimentScoreboard({ lanes, days }: { lanes: FlowLane[]; days: number }) {
  const anyPurchase = lanes.some((l) => l.purchases > 0);
  // Sem compras ainda, compara pelo clique no checkout (e diz isso na tela).
  const metric = anyPurchase ? "compra" : "checkout";
  const arms = lanes.map((l) => ({ successes: anyPurchase ? l.purchases : l.checkouts, trials: l.visitors }));
  const chances = chanceToBeBest(arms);
  const total = arms.reduce((s, a) => s + a.successes, 0);
  const result = verdict(lanes.map((l) => l.key), chances, days, total);

  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-medium">Variante</th>
              <th className="py-1 pr-3 text-right font-medium">Visitantes</th>
              <th className="py-1 pr-3 text-right font-medium">Checkout</th>
              <th className="py-1 pr-3 text-right font-medium">Compras</th>
              <th className="py-1 pr-3 text-right font-medium">Conversão ({metric})</th>
              <th className="py-1 pr-3 text-right font-medium">Receita</th>
              <th className="py-1 text-right font-medium">Chance de ser a melhor</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {lanes.map((l, i) => (
              <tr key={l.key} className="border-t">
                <td className="py-1.5 pr-3 font-medium">
                  {l.key} · {l.label} <span className="text-muted-foreground">v{l.versionNumber}</span>
                </td>
                <td className="py-1.5 pr-3 text-right">{l.visitors.toLocaleString("pt-BR")}</td>
                <td className="py-1.5 pr-3 text-right">{l.checkouts.toLocaleString("pt-BR")}</td>
                <td className="py-1.5 pr-3 text-right">{l.purchases.toLocaleString("pt-BR")}</td>
                <td className="py-1.5 pr-3 text-right">{pct(l.visitors ? arms[i].successes / l.visitors : 0)}</td>
                <td className="py-1.5 pr-3 text-right">{money(l.revenue)}</td>
                <td className="py-1.5 text-right font-semibold">{pct(chances[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        {result.kind === "winner" ? (
          <span className="font-semibold">✓ Variante {result.key} venceu: dá para encerrar o teste com ela na tela de Versões.</span>
        ) : (
          <span className="text-muted-foreground">⏳ {result.reason}.</span>
        )}{" "}
        <span className="text-xs text-muted-foreground">
          Regra: ≥{DECISION.minChance * 100}% de chance e no mínimo {DECISION.minDays} dias.
          {!anyPurchase && " Sem compras ligadas ainda: comparando por clique no checkout."}
        </span>
      </p>
    </div>
  );
}
