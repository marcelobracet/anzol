import type { Offer } from "@/features/quiz/document/schema";

// Repassados da URL do quiz ao checkout. src/sck são os campos de rastreamento da Hotmart.
export const TRACKING_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "src", "sck"] as const;
const MAX_VALUE_LENGTH = 200;

export function activePrice(offer: Offer, now: Date): "promo" | "full" {
  return offer.promo && new Date(offer.promo.expiresAt).getTime() > now.getTime() ? "promo" : "full";
}

// UTMs da URL do quiz sobrescrevem as do checkout; nada além delas é repassado.
// xcod: indexador da Hotmart. Volta no webhook e liga a compra à sessão que clicou (ver docs/rastreamento-server-side.md).
export const XCOD = /^[A-Za-z0-9_-]{8,64}$/;

export function buildCheckoutUrl(offer: Offer, options: { now: Date; pageSearch: string; xcod?: string }): string {
  const base = activePrice(offer, options.now) === "promo" && offer.promo ? offer.promo.url : offer.fullPriceUrl;
  const page = new URLSearchParams(options.pageSearch);
  const tracking = TRACKING_PARAMS.flatMap((key) => {
    const value = page.get(key)?.trim();
    return value ? [[key, value.slice(0, MAX_VALUE_LENGTH)] as const] : [];
  });
  const xcod = options.xcod && XCOD.test(options.xcod) ? options.xcod : undefined;
  if (tracking.length === 0 && !xcod) return base;

  const url = new URL(base);
  for (const [key, value] of tracking) url.searchParams.set(key, value);
  if (xcod) url.searchParams.set("xcod", xcod);
  return url.toString();
}
