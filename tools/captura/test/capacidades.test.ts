import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { RepositorioOfertasSupabase } from "../src/ofertas/supabase.ts";
import { RepositorioSupabase } from "../src/fila/supabase.ts";
import type { Capacidades } from "../src/fila/capacidades.ts";

const cap: Capacidades = { versao: 1, armazenamento: "r2", sessaoSwipe: true };
const PEDIDO = { id: "c1", url: "http://q/", idioma: null, nome_interno: null, limites: {}, tentativas: 1 };
const OFERTA = { id: "o1", fonte: "swipeoffers", fonte_id: "a", url: "https://u/", tentativas: 1 };

/** Banco simulado: `migrada` liga as funções novas; a de 1 argumento passa a devolver 0 linhas, como na 0020. */
function banco(migrada: boolean, linha: unknown) {
  const chamadas: { url: string; corpo: Record<string, unknown> }[] = [];
  const http = (async (url: string, init: RequestInit) => {
    const corpo = JSON.parse(init.body as string) as Record<string, unknown>;
    chamadas.push({ url, corpo });
    const nova = "p_versao" in corpo;
    if (nova && !migrada) return new Response(JSON.stringify({ code: "PGRST202", message: "Could not find the function" }), { status: 404 });
    return new Response(JSON.stringify(migrada && !nova ? [] : [linha]), { status: 200 });
  }) as typeof fetch;
  return { chamadas, http };
}

describe("worker novo", () => {
  test("captura: informa versão e armazenamento", async () => {
    const b = banco(true, PEDIDO);
    const p = await new RepositorioSupabase("https://p.supabase.co", "k", b.http, cap).pegarProximo("vps-vitral");
    assert.equal(p?.id, "c1");
    assert.deepEqual(b.chamadas.map((c) => c.corpo), [{ p_worker: "vps-vitral", p_versao: 1, p_armazenamento: "r2" }]);
  });

  test("captura: antes da migração cai na função de 1 argumento e ainda funciona", async () => {
    const b = banco(false, PEDIDO);
    const p = await new RepositorioSupabase("https://p.supabase.co", "k", b.http, cap).pegarProximo("vps-vitral");
    assert.equal(p?.id, "c1");
    assert.equal(b.chamadas.length, 2);
    assert.deepEqual(b.chamadas[1].corpo, { p_worker: "vps-vitral" });
  });

  test("oferta: informa também a sessão do Swipe Offers", async () => {
    const b = banco(true, OFERTA);
    const o = await new RepositorioOfertasSupabase("https://p.supabase.co", "k", b.http, cap).pegarProxima("vps-vitral");
    assert.equal(o?.id, "o1");
    assert.deepEqual(b.chamadas[0].corpo, { p_worker: "vps-vitral", p_versao: 1, p_armazenamento: "r2", p_sessao: true });
  });

  test("oferta: antes da migração cai na função de 1 argumento", async () => {
    const b = banco(false, OFERTA);
    const o = await new RepositorioOfertasSupabase("https://p.supabase.co", "k", b.http, cap).pegarProxima("w");
    assert.equal(o?.id, "o1");
    assert.deepEqual(b.chamadas[1].corpo, { p_worker: "w" });
  });

  test("outro erro (500) não cai no fallback", async () => {
    const http = (async () => new Response("boom", { status: 500 })) as unknown as typeof fetch;
    await assert.rejects(new RepositorioSupabase("https://p.supabase.co", "k", http, cap).pegarProximo("w"), /500/);
  });
});

describe("worker antigo (sem capacidades)", () => {
  test("depois da migração recebe zero linhas", async () => {
    const b = banco(true, PEDIDO);
    assert.equal(await new RepositorioSupabase("https://p.supabase.co", "k", b.http).pegarProximo("vps-marcelo"), null);
    assert.equal(await new RepositorioOfertasSupabase("https://p.supabase.co", "k", b.http).pegarProxima("vps-marcelo"), null);
  });
});
