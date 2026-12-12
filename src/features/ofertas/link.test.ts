import { describe, expect, it } from "vitest";
import { validarLinkOferta } from "./link";

describe("validarLinkOferta", () => {
  it("aceita o link de swipe file e normaliza", () => {
    const r = validarLinkOferta("  https://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a?utm=x#topo ");
    expect(r).toEqual({ success: true, data: { fonteId: "i3XSKewZilY2oO7Uio5a", url: "https://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a" } });
    expect(validarLinkOferta("https://swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a/").success).toBe(true);
  });

  it.each([
    ["", /Cole o link/],
    [undefined, /Cole o link/],
    ["lixo", /não parece um link/],
    ["http://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a", /Swipe Offers/],
    ["https://www.swipeoffers.com.br.evil.com/swipe-files/i3XSKewZilY2oO7Uio5a", /Swipe Offers/],
    ["https://evil.com/swipe-files/i3XSKewZilY2oO7Uio5a", /Swipe Offers/],
    ["https://www.swipeoffers.com.br/", /swipe-files/],
    ["https://www.swipeoffers.com.br/swipe-files/", /swipe-files/],
    ["https://www.swipeoffers.com.br/swipe-files/a/b", /swipe-files/],
    ["https://www.swipeoffers.com.br/swipe-files/curto", /swipe-files/],
    ["https://www.swipeoffers.com.br/swipe-files/id com espaço aqui", /swipe-files/],
  ])("recusa %j", (valor, mensagem) => {
    const r = validarLinkOferta(valor);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error).toMatch(mensagem);
  });
});
