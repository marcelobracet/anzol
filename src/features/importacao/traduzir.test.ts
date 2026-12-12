import { describe, expect, it, vi } from "vitest";
import { captura, tela } from "./fixtures";
import { precisaTraduzir, traduzirCaptura, traduzirSePreciso, tradutorAnthropic, tradutorNulo, tradutorPadrao, type Tradutor } from "./traduzir";

const funil = () =>
  captura(
    [
      tela("a", { titulo: "Oi", textos: ["Oi", "Escolha"], clicaveis: [{ rotulo: "Sim", tag: "button", destino: "interno" }], campos: [{ tag: "input", tipo: "email", nome: "email", placeholder: "Seu e-mail", obrigatorio: true }] }),
      tela("b", { titulo: "Sim", textos: ["Oi"] }),
    ],
    [["a", "b", "Sim", "opcao"]],
  );

function falso(): Tradutor & { chamadas: string[][] } {
  const chamadas: string[][] = [];
  return { chamadas, async traduzir(textos, idioma) { chamadas.push(textos); return textos.map((t) => `${idioma}:${t}`); } };
}

describe("traduzirCaptura", () => {
  it("traduz cada texto distinto uma vez e mantém rótulos de opção iguais aos das arestas", async () => {
    const t = falso();
    const saida = await traduzirCaptura(funil(), "es-419", t);
    expect(t.chamadas).toHaveLength(1);
    expect(t.chamadas[0].sort()).toEqual(["Escolha", "Oi", "Seu e-mail", "Sim"]);
    expect(saida.telas[0].clicaveis[0].rotulo).toBe("es-419:Sim");
    expect(saida.grafo.arestas[0].rotulo).toBe(saida.telas[0].clicaveis[0].rotulo);
    expect(saida.telas[0].campos[0].placeholder).toBe("es-419:Seu e-mail");
    expect(saida.telas[1].textos).toEqual(["es-419:Oi"]);
  });

  it("rejeita tradutor que devolve quantidade diferente", async () => {
    await expect(traduzirCaptura(funil(), "es", { async traduzir() { return ["x"]; } })).rejects.toThrow("quantidade");
  });
});

describe("traduzirSePreciso", () => {
  it("sem idioma ou na mesma língua mantém o texto e não chama o tradutor", async () => {
    const t = falso();
    expect(precisaTraduzir(funil(), "pt-BR")).toBe(false);
    expect((await traduzirSePreciso(funil(), undefined, t)).captura.telas[0].textos[0]).toBe("Oi");
    await traduzirSePreciso(funil(), "pt-BR", t);
    expect(t.chamadas).toHaveLength(0);
  });

  it("falha do tradutor vira aviso e o texto fica no original", async () => {
    const r = await traduzirSePreciso(funil(), "es-419", { async traduzir() { throw new Error("HTTP 500"); } });
    expect(r.captura.telas[0].textos[0]).toBe("Oi");
    expect(r.avisos[0]).toContain("Tradução falhou");
  });
});

describe("tradutores", () => {
  it("tradutorPadrao: sem chave é o nulo; com chave usa a Anthropic", async () => {
    expect(tradutorPadrao({})).toBe(tradutorNulo);
    expect(tradutorPadrao({ ANTHROPIC_API_KEY: "  " })).toBe(tradutorNulo);
    expect(tradutorPadrao({ ANTHROPIC_API_KEY: "k" })).not.toBe(tradutorNulo);
    expect(await tradutorNulo.traduzir(["a"], "es")).toEqual(["a"]);
  });

  it("tradutorAnthropic chama a API com o modelo certo e lê o array", async () => {
    const doFetch = vi.fn(async () => new Response(JSON.stringify({ content: [{ type: "text", text: '["hola","adiós"]' }] }), { status: 200 }));
    const saida = await tradutorAnthropic("chave", doFetch as unknown as typeof fetch).traduzir(["oi", "tchau"], "es-419");
    expect(saida).toEqual(["hola", "adiós"]);
    const [url, init] = doFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["x-api-key"]).toBe("chave");
    expect(JSON.parse(init.body as string).model).toBe("claude-haiku-5-5");
  });

  it("erro de HTTP e resposta com quantidade errada viram exceção", async () => {
    const ruim = (corpo: object, status = 200) => tradutorAnthropic("k", (async () => new Response(JSON.stringify(corpo), { status })) as unknown as typeof fetch);
    await expect(ruim({}, 429).traduzir(["a"], "es")).rejects.toThrow("429");
    await expect(ruim({ content: [{ type: "text", text: '["a","b"]' }] }).traduzir(["a"], "es")).rejects.toThrow("quantidade");
  });
});
