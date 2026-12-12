import type { Result } from "@/features/quiz/types";

// Só links de swipe file do Swipe Offers: https://www.swipeoffers.com.br/swipe-files/<id>.
// (Mesma regra do coletor em tools/captura/src/ofertas/limpar.ts.)
const ID_SWIPE = /^[A-Za-z0-9_-]{6,64}$/;
const HOSTS = new Set(["www.swipeoffers.com.br", "swipeoffers.com.br"]);

export type LinkOferta = { fonteId: string; url: string };

export function urlDoSwipe(fonteId: string): string {
  return `https://www.swipeoffers.com.br/swipe-files/${fonteId}`;
}

export function validarLinkOferta(valor: unknown): Result<LinkOferta> {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) return { success: false, error: "Cole o link da oferta no Swipe Offers" };
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return { success: false, error: "Isso não parece um link. Cole o endereço completo da oferta." };
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname)) {
    return { success: false, error: "O link precisa ser do Swipe Offers (swipeoffers.com.br)" };
  }
  const id = url.pathname.match(/^\/swipe-files\/([^/]+)\/?$/)?.[1];
  if (!id || !ID_SWIPE.test(id)) {
    return { success: false, error: "O link precisa ser de uma oferta: swipeoffers.com.br/swipe-files/<id>" };
  }
  return { success: true, data: { fonteId: id, url: urlDoSwipe(id) } };
}
