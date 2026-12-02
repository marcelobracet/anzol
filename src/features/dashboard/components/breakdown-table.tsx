import Link from "next/link";
import type { BreakdownRow } from "../breakdown";

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const num = (value: number) => value.toLocaleString("pt-BR");

// Tabela do funil por corte: uma linha por valor, com barra de visitantes e taxa de checkout.
// rowHref: link de cada grupo para as respostas só dele (o grupo "Outros" não tem link).
export function BreakdownTable({ rows, cutLabel, rowHref }: { rows: BreakdownRow[]; cutLabel: string; rowHref?: (value: string) => string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Sem visitas no período.</p>;
  const max = Math.max(...rows.map((r) => r.visitors), 1);
  const showPurchases = rows.some((r) => r.purchases !== null);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">Funil por {cutLabel}</caption>
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-medium">{cutLabel}</th>
            <th scope="col" className="py-2 pr-3 font-medium">Visitantes</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Leads</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Checkout</th>
            <th scope="col" className="py-2 pr-3 text-right font-medium">Taxa de checkout</th>
            {showPurchases && <th scope="col" className="py-2 text-right font-medium">Compras</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.value} className="border-b last:border-0">
              <th scope="row" className="max-w-[220px] truncate py-2 pr-3 text-left font-medium" title={r.value || undefined}>
                {rowHref && r.value !== "__outros" ? (
                  <Link href={rowHref(r.value)} className="underline-offset-2 hover:underline">{r.label}</Link>
                ) : (
                  r.label
                )}
              </th>
              <td className="py-2 pr-3">
                <div className="flex items-center gap-2">
                  <div className="h-2 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(r.visitors / max) * 100}%` }} />
                  </div>
                  <span className="tabular-nums">{num(r.visitors)}</span>
                </div>
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.leads)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{num(r.checkouts)}</td>
              <td className="py-2 pr-3 text-right font-semibold tabular-nums">{pct(r.checkoutRate)}</td>
              {showPurchases && <td className="py-2 text-right tabular-nums">{r.purchases === null ? "—" : num(r.purchases)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
