import type { FlowLane } from "../flow";

// Cores categóricas fixas por variante (validadas no dataviz, claro e escuro). A cor segue a variante, nunca a posição.
const LANE_FILL: Record<string, string> = {
  A: "fill-[#257de0] dark:fill-[#338ced]",
  B: "fill-[#f47230] dark:fill-[#e76624]",
  C: "fill-[#00b894] dark:fill-[#00a888]",
  all: "fill-[#257de0] dark:fill-[#338ced]",
};
const fillOf = (key: string) => LANE_FILL[key] ?? LANE_FILL.all;

const ROW = 26;
const BAR = 14;
const LABEL_W = 210;
const WIDTH = 760;
const TOP = 34;
const nf = (n: number) => n.toLocaleString("pt-BR");
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// Nome para o gráfico: sem as anotações internas entre colchetes (ex.: "[IMG: …]"); o nome inteiro fica no tooltip.
export const chartLabel = (s: string) => s.replace(/\s*\[[^\]]*\]?/g, "").trim() || s;
const isEnd = (key: string) => key === "checkout" || key === "purchase";

/**
 * Fluxo etapa a etapa, uma raia por variante, mesma escala para todas.
 * A largura da barra é quantas pessoas chegaram; a faixa clara até a barra seguinte mostra quem seguiu.
 */
export function FlowChart({ lanes, numbered = true }: { lanes: FlowLane[]; numbered?: boolean }) {
  const rowsCount = Math.max(...lanes.map((l) => l.rows.length));
  const laneW = (WIDTH - LABEL_W) / lanes.length;
  const barMax = laneW - 70; // espaço para o número à direita
  const max = Math.max(1, ...lanes.map((l) => l.rows[0]?.sessions ?? 0));
  const w = (n: number) => (n > 0 ? Math.max(2, (n / max) * barMax) : 0);
  const height = TOP + rowsCount * ROW + 8;
  const labels = lanes.reduce((a, b) => (b.rows.length > a.rows.length ? b : a)).rows;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} className="w-full" role="img" aria-label="Fluxo de pessoas por etapa e variante">
      {lanes.map((lane, li) => {
        const x0 = LABEL_W + li * laneW;
        return (
          <g key={lane.key}>
            <rect x={x0} y={TOP - 22} width={10} height={10} rx={2} className={fillOf(lane.key)} />
            <text x={x0 + 16} y={TOP - 13} className="fill-foreground text-[12px] font-semibold">
              {lane.key === "all" ? lane.label : `${lane.key} · ${clip(lane.label, 18)}`}
              {lane.versionNumber != null && <tspan className="fill-muted-foreground font-normal"> v{lane.versionNumber}</tspan>}
            </text>
            {lane.rows.map((row, i) => {
              const y = TOP + (isEnd(row.key) ? rowsCount - (lane.rows.length - i) : i) * ROW;
              const next = lane.rows[i + 1];
              const nextY = next ? TOP + (isEnd(next.key) ? rowsCount - (lane.rows.length - i - 1) : i + 1) * ROW : 0;
              return (
                <g key={row.key}>
                  {next && (
                    <polygon
                      points={`${x0},${y + BAR} ${x0 + w(row.sessions)},${y + BAR} ${x0 + w(next.sessions)},${nextY} ${x0},${nextY}`}
                      className={`${fillOf(lane.key)} opacity-20`}
                    />
                  )}
                  <rect x={x0} y={y} width={w(row.sessions)} height={BAR} rx={3} className={fillOf(lane.key)}>
                    <title>
                      {`${lane.key === "all" ? "" : `${lane.key} · `}${row.label}: ${nf(row.sessions)} pessoas · ${pct(row.fromStart)} do início${i > 0 ? ` · −${pct(row.dropFromPrevious)} vs etapa anterior` : ""}`}
                    </title>
                  </rect>
                  <text x={x0 + w(row.sessions) + 6} y={y + BAR - 3} className="fill-muted-foreground text-[11px] tabular-nums">
                    {nf(row.sessions)}
                    {i > 0 && row.dropFromPrevious >= 0.3 && <tspan className="fill-destructive"> −{Math.round(row.dropFromPrevious * 100)}%</tspan>}
                  </text>
                </g>
              );
            })}
          </g>
        );
      })}
      {labels.map((row, i) => (
        <text key={row.key} x={0} y={TOP + i * ROW + BAR - 3} className={`text-[11px] ${isEnd(row.key) ? "fill-foreground font-semibold" : "fill-muted-foreground"}`}>
          <title>{row.label}</title>
          {isEnd(row.key) || !numbered ? clip(chartLabel(row.label), 32) : `${i + 1}. ${clip(chartLabel(row.label), 28)}`}
        </text>
      ))}
    </svg>
  );
}
