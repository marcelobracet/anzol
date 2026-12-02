import "server-only";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { CUTS, type BreakdownCount, type Cut } from "./breakdown";
import type { VariantPurchase } from "./experiment-results";
import type { EventCount } from "./funnel";
import type { RetentionRow } from "./retention";

export type FunnelStats = {
  counts: EventCount[];
  purchases: { count: number; revenue: { currency: string; amount: number }[] };
};

type Filter = { versionId: string | null; from: string; to: string };

function devStats(quizId: string, { versionId }: Filter): FunnelStats {
  const events = devMemoryStore().tracking.events.filter((e) => e.quizId === quizId && (!versionId || e.versionId === versionId));
  const groups = new Map<string, Set<string>>();
  for (const e of events) {
    const key = `${e.type}|${e.stepId ?? ""}`;
    groups.set(key, (groups.get(key) ?? new Set()).add(e.sessionId));
  }
  const counts = [...groups].map(([key, sessions]) => {
    const [type, stepId] = key.split("|");
    return { type, stepId: stepId || null, sessions: sessions.size };
  });
  const approved = devMemoryStore().purchases.rows.filter((p) => p.quizId === quizId && p.status === "approved");
  return { counts, purchases: { count: approved.length, revenue: [] } };
}

export async function loadFunnelStats(quizId: string, filter: Filter): Promise<FunnelStats> {
  if (devMemoryEnabled()) return devStats(quizId, filter);
  const db = supabaseAdmin();
  const [events, purchases] = await Promise.all([
    db.rpc("funnel_stats", { p_quiz_id: quizId, p_version_id: filter.versionId, p_from: filter.from, p_to: filter.to }),
    db
      .from("purchases")
      .select("amount, currency")
      .eq("quiz_id", quizId)
      .eq("status", "approved")
      .gte("created_at", filter.from)
      .lt("created_at", filter.to),
  ]);
  if (events.error) throw new Error(`Supabase funnel_stats: ${events.error.message}`);
  if (purchases.error) throw new Error(`Supabase purchases: ${purchases.error.message}`);

  const revenue = new Map<string, number>();
  for (const p of purchases.data ?? []) {
    if (p.currency && p.amount != null) revenue.set(p.currency, (revenue.get(p.currency) ?? 0) + Number(p.amount));
  }
  return {
    counts: (events.data ?? []).map((r: { type: string; step_id: string | null; sessions: number }) => ({
      type: r.type,
      stepId: r.step_id,
      sessions: Number(r.sessions),
    })),
    purchases: {
      count: purchases.data?.length ?? 0,
      revenue: [...revenue].map(([currency, amount]) => ({ currency, amount })),
    },
  };
}

/** Por step VSL: histograma de segundo máximo assistido por sessão. */
export type RetentionStats = Record<string, RetentionRow[]>;

function toRetentionStats(rows: { stepId: string; maxSecond: number; sessions: number }[]): RetentionStats {
  const byStep: RetentionStats = {};
  for (const { stepId, ...row } of rows) byStep[stepId] = [...(byStep[stepId] ?? []), row];
  return byStep;
}

function devRetention(quizId: string, { versionId }: Filter): RetentionStats {
  const maxBySession = new Map<string, number>();
  for (const e of devMemoryStore().tracking.events) {
    if (e.quizId !== quizId || e.type !== "vsl_progress" || e.videoSecond === null || !e.stepId) continue;
    if (versionId && e.versionId !== versionId) continue;
    const key = `${e.stepId}|${e.sessionId}`;
    maxBySession.set(key, Math.max(maxBySession.get(key) ?? 0, e.videoSecond));
  }
  const histogram = new Map<string, number>();
  for (const [key, max] of maxBySession) {
    const histKey = `${key.split("|")[0]}|${max}`;
    histogram.set(histKey, (histogram.get(histKey) ?? 0) + 1);
  }
  return toRetentionStats(
    [...histogram].map(([key, sessions]) => {
      const [stepId, max] = key.split("|");
      return { stepId, maxSecond: Number(max), sessions };
    }),
  );
}

export async function loadRetentionStats(quizId: string, filter: Filter): Promise<RetentionStats> {
  if (devMemoryEnabled()) return devRetention(quizId, filter);
  const { data, error } = await supabaseAdmin().rpc("vsl_retention", {
    p_quiz_id: quizId,
    p_version_id: filter.versionId,
    p_from: filter.from,
    p_to: filter.to,
  });
  if (error) throw new Error(`Supabase vsl_retention: ${error.message}`);
  return toRetentionStats(
    (data ?? []).map((r: { step_id: string; max_second: number; sessions: number }) => ({
      stepId: r.step_id,
      maxSecond: Number(r.max_second),
      sessions: Number(r.sessions),
    })),
  );
}

/** Funil de uma versão (variante do teste A/B): eventos da versão e compras ligadas a ela pelo xcod. */
export async function loadVersionStats(quizId: string, versionId: string, range: { from: string; to: string }): Promise<FunnelStats> {
  if (devMemoryEnabled()) return devStats(quizId, { versionId, ...range });
  const db = supabaseAdmin();
  const [events, purchases] = await Promise.all([
    db.rpc("funnel_stats", { p_quiz_id: quizId, p_version_id: versionId, p_from: range.from, p_to: range.to }),
    db
      .from("purchases")
      .select("amount, currency")
      .eq("quiz_id", quizId)
      .eq("version_id", versionId)
      .eq("status", "approved")
      .gte("created_at", range.from)
      .lt("created_at", range.to),
  ]);
  if (events.error) throw new Error(`Supabase funnel_stats: ${events.error.message}`);
  if (purchases.error) throw new Error(`Supabase purchases: ${purchases.error.message}`);
  const revenue = new Map<string, number>();
  for (const p of purchases.data ?? []) {
    if (p.currency && p.amount != null) revenue.set(p.currency, (revenue.get(p.currency) ?? 0) + Number(p.amount));
  }
  return {
    counts: (events.data ?? []).map((r: { type: string; step_id: string | null; sessions: number }) => ({
      type: r.type,
      stepId: r.step_id,
      sessions: Number(r.sessions),
    })),
    purchases: { count: purchases.data?.length ?? 0, revenue: [...revenue].map(([currency, amount]) => ({ currency, amount })) },
  };
}

const CUT_FIELD = {
  device: (e: DevEvent) => e.device,
  country: (e: DevEvent) => e.country,
  ab_variant: (e: DevEvent) => e.abVariant,
  utm_source: (e: DevEvent) => e.utm.utm_source,
  utm_campaign: (e: DevEvent) => e.utm.utm_campaign,
  utm_content: (e: DevEvent) => e.utm.utm_content,
} satisfies Record<Cut, (e: DevEvent) => string | null | undefined>;
type DevEvent = ReturnType<typeof devMemoryStore>["tracking"]["events"][number];

/** Em dev: valor do corte de cada sessão (pelo primeiro evento). */
export function devSessionValues(quizId: string, versionId: string | null, cut: Cut): Map<string, string> {
  const valueOf = new Map<string, string>();
  for (const e of devMemoryStore().tracking.events) {
    if (e.quizId !== quizId || (versionId && e.versionId !== versionId) || valueOf.has(e.sessionId)) continue;
    valueOf.set(e.sessionId, CUT_FIELD[cut](e) ?? "");
  }
  return valueOf;
}

function devBreakdown(quizId: string, { versionId }: Filter, cut: Cut): BreakdownCount[] {
  const events = devMemoryStore().tracking.events.filter((e) => e.quizId === quizId && (!versionId || e.versionId === versionId));
  const valueOf = new Map<string, string>();
  for (const e of events) if (!valueOf.has(e.sessionId)) valueOf.set(e.sessionId, CUT_FIELD[cut](e) ?? "");
  const groups = new Map<string, Set<string>>();
  for (const e of events) {
    const key = `${valueOf.get(e.sessionId)}|${e.type}|${e.stepId ?? ""}`;
    groups.set(key, (groups.get(key) ?? new Set()).add(e.sessionId));
  }
  return [...groups].map(([key, sessions]) => {
    const [value, type, stepId] = key.split("|");
    return { value, type, stepId: stepId || null, sessions: sessions.size };
  });
}

/** Funil por corte (dispositivo, país, variante ou UTM do primeiro toque) e compras por UTM, quando o corte existe na compra. */
export async function loadBreakdown(
  quizId: string,
  filter: Filter,
  cut: Cut,
): Promise<{ counts: BreakdownCount[]; purchases: Map<string, number> | null }> {
  const purchaseKey = CUTS[cut].purchaseKey;
  if (devMemoryEnabled()) return { counts: devBreakdown(quizId, filter, cut), purchases: purchaseKey ? new Map() : null };
  const db = supabaseAdmin();
  const [events, purchases] = await Promise.all([
    db.rpc("funnel_breakdown", { p_quiz_id: quizId, p_version_id: filter.versionId, p_from: filter.from, p_to: filter.to, p_dimension: cut }),
    purchaseKey
      ? db.from("purchases").select("utm").eq("quiz_id", quizId).eq("status", "approved").gte("created_at", filter.from).lt("created_at", filter.to)
      : Promise.resolve(null),
  ]);
  if (events.error) throw new Error(`Supabase funnel_breakdown: ${events.error.message}`);
  if (purchases?.error) throw new Error(`Supabase purchases: ${purchases.error.message}`);

  let byValue: Map<string, number> | null = null;
  if (purchaseKey && purchases) {
    byValue = new Map();
    for (const p of purchases.data ?? []) {
      const value = String((p.utm as Record<string, unknown> | null)?.[purchaseKey] ?? "");
      byValue.set(value, (byValue.get(value) ?? 0) + 1);
    }
  }
  return {
    counts: (events.data ?? []).map((r: { value: string; type: string; step_id: string | null; sessions: number }) => ({
      value: r.value,
      type: r.type,
      stepId: r.step_id,
      sessions: Number(r.sessions),
    })),
    purchases: byValue,
  };
}

/** Compras aprovadas de uma versão no período, com o produto (para separar venda principal de upsell). */
export async function loadVersionPurchases(
  quizId: string,
  versionId: string,
  range: { from: string; to: string },
): Promise<VariantPurchase[]> {
  if (devMemoryEnabled()) {
    return devMemoryStore()
      .purchases.rows.filter((p) => p.quizId === quizId && p.versionId === versionId && p.status === "approved")
      .map((p) => ({ productId: p.productId, amount: p.amount ?? null, currency: p.currency ?? null }));
  }
  const { data, error } = await supabaseAdmin()
    .from("purchases")
    .select("product_id, amount, currency")
    .eq("quiz_id", quizId)
    .eq("version_id", versionId)
    .eq("status", "approved")
    .gte("created_at", range.from)
    .lt("created_at", range.to);
  if (error) throw new Error(`Supabase purchases: ${error.message}`);
  return (data ?? []).map((p: { product_id: string | null; amount: number | string | null; currency: string | null }) => ({
    productId: p.product_id,
    amount: p.amount == null ? null : Number(p.amount),
    currency: p.currency,
  }));
}
