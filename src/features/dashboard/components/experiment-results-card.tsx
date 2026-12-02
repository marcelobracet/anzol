import { DECISION } from "../flow";
import type { ExperimentResults } from "../experiment-results";

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const int = (v: number) => v.toLocaleString("pt-BR");
const fmt = (x: { currency: string; amount: number }) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: x.currency }).format(x.amount);

// Variantes lado a lado, do quiz à compra e ao upsell, com a chance de cada uma ser a melhor.
export function ExperimentResultsCard({ results }: { results: ExperimentResults }) {
  const { variants, metric, verdict } = results;
  const top = Math.max(...variants.map((v) => v.chance));
  const cols: [string, (v: ExperimentResults["variants"][number]) => string][] = [
    ["Visitantes", (v) => int(v.visitors)],
    ["Terminaram o quiz", (v) => `${int(v.completed)} · ${pct(v.visitors ? v.completed / v.visitors : 0)}`],
    ["Checkout", (v) => `${int(v.checkouts)} · ${pct(v.visitors ? v.checkouts / v.visitors : 0)}`],
    ["Vendas", (v) => `${int(v.sales)} · ${pct(v.visitors ? v.sales / v.visitors : 0)}`],
    ["Upsell", (v) => `${int(v.upsells)} · ${pct(v.upsellRate)} das vendas`],
    ["Receita", (v) => (v.revenue.length ? v.revenue.map(fmt).join(" · ") : "—")],
    ["Receita por visitante", (v) => (v.revenuePerVisitor ? fmt(v.revenuePerVisitor) : "—")],
    [`Chance de ser a melhor (${metric})`, (v) => pct(v.chance)],
  ];

  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left">
              <th className="py-1 pr-3 text-xs font-medium text-muted-foreground">Etapa</th>
              {variants.map((v) => (
                <th key={v.key} className="py-1 pr-3 text-right font-semibold">
                  {v.key} · {v.label} {v.versionNumber !== null && <span className="font-normal text-muted-foreground">v{v.versionNumber}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {cols.map(([label, cell], row) => (
              <tr key={label} className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">{label}</td>
                {variants.map((v) => (
                  <td
                    key={v.key}
                    className={`py-1.5 pr-3 text-right ${row === cols.length - 1 && v.chance === top && variants.length > 1 ? "font-semibold" : ""}`}
                  >
                    {cell(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        {verdict.kind === "winner" ? (
          <span className="font-semibold">✓ Variante {verdict.key} venceu: dá para encerrar o teste com ela.</span>
        ) : (
          <span className="text-muted-foreground">⏳ {verdict.reason}.</span>
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        Regra: ≥{DECISION.minChance * 100}% de chance e no mínimo {DECISION.minDays} dias.
        {metric === "checkout" && " Sem vendas ainda: comparando por clique no checkout."} Upsell é a compra de um produto
        fora das ofertas da versão; só entra quando a Hotmart devolve o código do checkout (xcod) na compra.
      </p>
    </div>
  );
}
