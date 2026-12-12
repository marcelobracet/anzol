import { describe, expect, it, vi } from "vitest";
import { capturaRamificada } from "./fixtures";
import { tradutorAnthropic, tradutorNulo, tradutorPadrao, traduzirCaptura } from "./traduzir";

describe("tradução", () => {
  it("o tradutor nulo mantém o texto e é o padrão sem chave", async () => {
    expect(await tradutorNulo.traduzir(["a", "b"], "es-419")).toEqual(["a", "b"]);
    expect(tradutorPadrao({})).toBe(tradutorNulo);
    expect(tradutorPadrao({ ANTHROPIC_API_KEY: "  " })).toBe(tradutorNulo);
    expect(tradutorPadrao({ ANTHROPIC_API_KEY: "k" })).not.toBe(tradutorNulo);
  });

  it("traduz rótulos e arestas juntos, para a opção continuar casando com a aresta", async () => {
    const tradutor = { traduzir: async (t: string[]) => t.map((s) => `ES:${s}`) };
    const c = await traduzirCaptura(capturaRamificada(), "es-419", tradutor);
    const inicio = c.telas[0];
    expect(inicio.textos[0]).toBe("ES:Qual seu objetivo?");
    expect(inicio.clicaveis.map((x) => x.rotulo)).toEqual(["ES:Emagrecer", "ES:Ganhar massa"]);
    expect(c.grafo.arestas[0].rotulo).toBe("ES:Emagrecer");
    expect(capturaRamificada().telas[0].textos[0]).toBe("Qual seu objetivo?"); // original intacto
  });

  it("chama a API da Anthropic com o modelo certo e valida a resposta", async () => {
    const doFetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      const entrada = JSON.parse(JSON.parse(String(init?.body)).messages[0].content) as string[];
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(entrada.map((s) => s.toUpperCase())) }] }));
    });
    const t = tradutorAnthropic("chave-de-teste", doFetch as unknown as typeof fetch);
    expect(await t.traduzir(["oi"], "es-419")).toEqual(["OI"]);
    const [url, init] = doFetch.mock.calls[0];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(JSON.parse(String(init?.body)).model).toBe("claude-haiku-5-5");
    expect((init?.headers as Record<string, string>)["x-api-key"]).toBe("chave-de-teste");

    const torta = tradutorAnthropic("k", (async () => new Response(JSON.stringify({ content: [{ type: "text", text: "[\"só um\"]" }] }))) as unknown as typeof fetch);
    await expect(torta.traduzir(["a", "b"], "es-419")).rejects.toThrow("quantidade");
  });
});
