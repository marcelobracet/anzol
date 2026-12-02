import type { Step } from "@/features/steps/schema";
import { buildFunnel, type EventCount, type FunnelRow } from "./funnel";

// Diagrama de fluxo: uma raia por variante (ou uma só, sem teste A/B), etapa a etapa até checkout e compra.
export type FlowLane = {
  key: string; // "A", "B", "C" ou "all"
  label: string;
  versionNumber: number | null;
  rows: FunnelRow[];
  visitors: number;
  checkouts: number;
  purchases: number;
  revenue: { currency: string; amount: number }[];
};

export type LaneInput = {
  key: string;
  label: string;
  versionNumber: number | null;
  steps: Step[];
  counts: EventCount[];
  purchases: { count: number; revenue: { currency: string; amount: number }[] };
};

export function buildLane(input: LaneInput): FlowLane {
  const funnel = buildFunnel(input.steps, input.counts, input.purchases);
  return {
    key: input.key,
    label: input.label,
    versionNumber: input.versionNumber,
    rows: funnel.rows,
    visitors: funnel.summary.visitors,
    checkouts: funnel.summary.checkouts,
    purchases: funnel.summary.purchases,
    revenue: input.purchases.revenue,
  };
}

// Gerador determinístico (mulberry32): o placar não muda a cada recarga com os mesmos dados.
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(random: () => number) {
  const u = Math.max(random(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
}

// Gamma(shape >= 1) por Marsaglia–Tsang.
function gamma(shape: number, random: () => number): number {
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number;
    let v: number;
    do {
      x = normal(random);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

function beta(a: number, b: number, random: () => number) {
  const x = gamma(a, random);
  return x / (x + gamma(b, random));
}

export type Arm = { successes: number; trials: number };

/**
 * Chance de cada variante ter a maior taxa de conversão (Beta-Binomial, priori uniforme).
 * Soma 1. Sem dados, divide igual.
 */
export function chanceToBeBest(arms: Arm[], draws = 20_000, seed = 42): number[] {
  if (arms.length === 0) return [];
  const random = rng(seed);
  const wins = arms.map(() => 0);
  for (let i = 0; i < draws; i++) {
    let best = 0;
    let bestValue = -1;
    arms.forEach((arm, k) => {
      const failures = Math.max(0, arm.trials - arm.successes);
      const value = beta(1 + arm.successes, 1 + failures, random);
      if (value > bestValue) {
        bestValue = value;
        best = k;
      }
    });
    wins[best]++;
  }
  return wins.map((w) => w / draws);
}

export const DECISION = { minChance: 0.95, minDays: 7 } as const;

export type Verdict = { kind: "winner"; key: string } | { kind: "waiting"; reason: string };

// Regra do desenho (docs/ab-por-versao.md): ≥95% de chance e no mínimo 7 dias.
export function verdict(keys: string[], chances: number[], days: number, metricTotal: number): Verdict {
  if (metricTotal === 0) return { kind: "waiting", reason: "Ainda sem conversões para comparar" };
  if (days < DECISION.minDays) return { kind: "waiting", reason: `Aguarde ${DECISION.minDays} dias (faltam ${Math.ceil(DECISION.minDays - days)})` };
  const top = chances.indexOf(Math.max(...chances));
  if (chances[top] >= DECISION.minChance) return { kind: "winner", key: keys[top] };
  return { kind: "waiting", reason: `Nenhuma variante passou de ${DECISION.minChance * 100}% ainda` };
}

const isEndKey = (key: string) => key === "checkout" || key === "purchase";

/**
 * Fluxo enxuto: recolhe sequências de etapas com queda menor que `threshold` numa linha só.
 * A primeira etapa, as quedas grandes, o checkout e a compra ficam sempre. Os rótulos já saem numerados.
 */
export function compactRows(rows: FunnelRow[], threshold = 0.1): FunnelRow[] {
  const out: FunnelRow[] = [];
  let run: { start: number; rows: FunnelRow[] } | null = null;
  const flush = () => {
    if (!run) return;
    const first = run.start + 1;
    const last = run.start + run.rows.length;
    if (run.rows.length === 1) {
      out.push({ ...run.rows[0], label: `${first}. ${run.rows[0].label}` });
    } else {
      const end = run.rows[run.rows.length - 1];
      const before = out[out.length - 1];
      out.push({
        key: `group-${first}-${last}`,
        label: `${first}–${last}. ${run.rows.length} etapas sem queda`,
        sessions: end.sessions,
        fromStart: end.fromStart,
        dropFromPrevious: before && before.sessions > 0 ? Math.round((1 - end.sessions / before.sessions) * 10_000) / 10_000 : 0,
      });
    }
    run = null;
  };
  rows.forEach((row, i) => {
    if (isEndKey(row.key)) {
      flush();
      out.push(row);
    } else if (i === 0 || row.dropFromPrevious >= threshold) {
      flush();
      out.push({ ...row, label: `${i + 1}. ${row.label}` });
    } else {
      run ??= { start: i, rows: [] };
      run.rows.push(row);
    }
  });
  flush();
  return out;
}
