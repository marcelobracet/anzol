// Sorteio do teste A/B (ver docs/ab-por-versao.md). Puro: roda no proxy e na página sem tocar no banco.
//
// O proxy transforma o visitante num "token" que entra no caminho interno /r/[host]/[ab]/...:
// - "b00".."b99": balde fixo do visitante (hash do cookie anzol_vid);
// - "kA".."kC": variante forçada por link (?ab=B).
// A página cruza o token com os pesos do experimento ativo. Sem experimento, o token é ignorado.

export const VISITOR_COOKIE = "anzol_vid";
export const FORCED_COOKIE = "anzol_ab";
export const VARIANT_KEYS = ["A", "B", "C"] as const;
export type VariantKey = (typeof VARIANT_KEYS)[number];

const VISITOR_ID = /^[A-Za-z0-9_-]{16,64}$/;
const BUCKETS = 100;

export type VariantToken = { kind: "bucket"; bucket: number } | { kind: "forced"; key: VariantKey };

export const isVisitorId = (value: string | undefined): value is string => !!value && VISITOR_ID.test(value);

export function parseVariantKey(value: string | null | undefined): VariantKey | null {
  const key = value?.trim().toUpperCase();
  return (VARIANT_KEYS as readonly string[]).includes(key ?? "") ? (key as VariantKey) : null;
}

// FNV-1a 32 bits: estável, rápido e igual em qualquer runtime.
export function bucketOf(visitorId: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < visitorId.length; i++) {
    hash ^= visitorId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % BUCKETS;
}

export function formatToken(token: VariantToken): string {
  return token.kind === "forced" ? `k${token.key}` : `b${String(token.bucket).padStart(2, "0")}`;
}

export function parseToken(raw: string | undefined): VariantToken | null {
  if (!raw) return null;
  const forced = /^k([A-C])$/.exec(raw);
  if (forced) return { kind: "forced", key: forced[1] as VariantKey };
  const bucket = /^b(\d{2})$/.exec(raw);
  return bucket ? { kind: "bucket", bucket: Number(bucket[1]) } : null;
}

export type WeightedVariant = { key: VariantKey; weight: number };

// Pesos são proporcionais (não precisam somar 100). Balde 0..99 cai na faixa acumulada.
export function pickVariant<V extends WeightedVariant>(variants: readonly V[], token: VariantToken | null): V | null {
  if (variants.length === 0) return null;
  if (token?.kind === "forced") return variants.find((v) => v.key === token.key) ?? null;
  const total = variants.reduce((sum, v) => sum + Math.max(0, v.weight), 0);
  if (total <= 0) return variants[0];
  const bucket = token?.kind === "bucket" ? token.bucket : 0;
  const point = ((bucket + 0.5) / BUCKETS) * total;
  let acc = 0;
  for (const variant of variants) {
    acc += Math.max(0, variant.weight);
    if (point < acc) return variant;
  }
  return variants[variants.length - 1];
}

// "/r/oferta.com/quiz" -> "/r/oferta.com/b42/quiz". O token sempre ocupa o segundo segmento.
export function withToken(rewrite: string, token: string): string {
  return rewrite.replace(/^(\/r\/[^/]+)/, `$1/${token}`);
}
