import type { Offer } from "@/features/quiz/document/schema";
import { readSessionId } from "@/features/tracking/client/utils";
import { buildCheckoutUrl } from "./checkout-url";

// Monta a URL no clique (promo pode ter expirado e as UTMs estão na URL atual).
// O id da sessão vai como xcod: é a mesma sessão do checkout_click gravado pelo tracker.
export function goToCheckout(offer: Offer, embedded: boolean): void {
  const url = buildCheckoutUrl(offer, { now: new Date(), pageSearch: window.location.search, xcod: readSessionId() });
  if (embedded) window.open(url, "_blank", "noopener");
  else window.location.assign(url);
}
