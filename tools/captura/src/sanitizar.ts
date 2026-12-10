// Regra 7 do plano: checkout, afiliado e rastreamento do original nunca entram na captura.
const CHECKOUT_HOST = /(^|\.)(pay\.hotmart\.com|hotmart\.com|kiwify\.com(\.br)?|pay\.kiwify\.com\.br|eduzz\.com|monetizze\.com\.br|ticto\.(io|com\.br)|perfectpay\.com\.br|stripe\.com|paypal\.com|mercadopago\.com(\.br)?|pagseguro\.uol\.com\.br|appmax\.com\.br|yampi\.io|cakto\.com\.br|greenn\.com\.br)$/i;
const CHECKOUT_PATH = /\/(checkout|pagamento|pagar|payment|comprar|buy|order|carrinho|cart)(\/|$|\?)/i;
const TRACKING = /(fbevents|connect\.facebook\.net|facebook\.com\/tr|google-analytics|googletagmanager|googleadservices|gtag\/js|\/gtm\.js|doubleclick|clarity\.ms|hotjar|analytics\.tiktok|tiktok\.com\/.*(pixel|events)|utmify|taboola|outbrain|snapchat\.com\/.*pixel|ads-twitter|\/pixel(\.js)?(\?|$))/i;
const PARAM_RASTREIO = /^(aff|affiliate|afid|af_id|ref|refid|src|sck|off|xcod|pid|tid|hsrc|fbclid|gclid|ttclid|msclkid|dclid|utm_.*|_ga|_gl|fb_.*|click_?id|subid|s[1-5])$/i;
const CHAVE_RASTREIO = /^(pixel|pixelId|pixel_id|fbq|fbp|fbc|gtm|gtmId|ga|gaId|gtag|trackingId|tracking_id|tiktokPixel|clarityId|checkout|checkoutUrl|checkout_url|paymentLink|payment_link|affiliate|affiliateId|aff)$/i;

function parse(u: string, base?: string): URL | null {
  try { return new URL(u, base); } catch { return null; }
}
export function ehCheckout(u: string, base?: string): boolean {
  const url = parse(u, base);
  if (!url || !/^https?:$/.test(url.protocol)) return false;
  return CHECKOUT_HOST.test(url.hostname) || CHECKOUT_PATH.test(url.pathname + "/");
}
export function ehRastreio(u: string): boolean {
  return TRACKING.test(u);
}
export function dominioDe(u: string, base?: string): string {
  return parse(u, base)?.host ?? "desconhecido";
}
/** Tira parâmetros de afiliado/rastreio de uma URL. Devolve a URL limpa (ou a original se não for URL). */
export function limparUrl(u: string): string {
  const url = parse(u);
  if (!url || !/^https?:$/.test(url.protocol)) return u;
  for (const k of [...url.searchParams.keys()]) if (PARAM_RASTREIO.test(k)) url.searchParams.delete(k);
  url.hash = "";
  return url.toString();
}

/** Percorre um JSON e remove: URLs de checkout, chaves de rastreamento e parâmetros de afiliado. */
export function limparJson(value: unknown, removidos: string[] = []): { value: unknown; removidos: string[] } {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      if (/^https?:\/\//i.test(v)) {
        if (ehCheckout(v) || ehRastreio(v)) { removidos.push(dominioDe(v)); return null; }
        return limparUrl(v);
      }
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v)) {
        if (CHAVE_RASTREIO.test(k)) { removidos.push(`chave:${k}`); continue; }
        out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  return { value: walk(value), removidos };
}

/** Só pelo domínio (usado em requisições que não são navegação, para não pegar /api/order por engano). */
export function ehCheckoutDominio(u: string, base?: string): boolean {
  const url = parse(u, base);
  return !!url && /^https?:$/.test(url.protocol) && CHECKOUT_HOST.test(url.hostname);
}
