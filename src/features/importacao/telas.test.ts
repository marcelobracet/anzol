import { describe, expect, it } from "vitest";
import { corSegura, midiasDaTela, motivoSemPrint, nomeDaMidia, printComLink, resumoSemPrint } from "./telas";

describe("motivoSemPrint", () => {
  it("com link https não há motivo", () => {
    expect(motivoSemPrint({ print: "a.png" }, "https://r2.exemplo/a.png", false)).toBeNull();
  });
  it("sem arquivo de print: não gerado", () => {
    expect(motivoSemPrint({ print: null }, null, false)?.codigo).toBe("nao_gerado");
  });
  it("gerado mas sem url: enviando enquanto anda, não guardado depois", () => {
    expect(motivoSemPrint({ print: "a.png" }, null, true)?.codigo).toBe("enviando");
    expect(motivoSemPrint({ print: "a.png" }, null, false)?.codigo).toBe("nao_guardado");
  });
  it("caminho local do worker não é link", () => {
    expect(printComLink("/dados/capturas/x/a.png")).toBe(false);
    expect(motivoSemPrint({ print: "a.png" }, "/dados/capturas/x/a.png", false)?.codigo).toBe("so_no_worker");
  });
});

describe("mídias da tela", () => {
  it("sem captura pronta não afirma se baixou", () => {
    expect(midiasDaTela({ midias: ["https://x/a/b.webp"] }, null)).toEqual([{ url: "https://x/a/b.webp", nome: "b.webp", tipo: null, bytes: null, baixada: null }]);
  });
  it("com captura pronta diz se o arquivo veio", () => {
    const captura = { midias: [
      { url: "https://x/ok.gif", tipo: "gif" as const, largura: 1, altura: 1, arquivo: "arquivos/ok.gif", bytes: 10, telas: [] },
      { url: "https://x/falta.mp4", tipo: "video" as const, largura: null, altura: null, arquivo: null, bytes: null, telas: [] },
    ] };
    const r = midiasDaTela({ midias: ["https://x/ok.gif", "https://x/falta.mp4", "https://x/fora.png"] }, captura);
    expect(r.map((m) => m.baixada)).toEqual([true, false, false]);
    expect(r[0].tipo).toBe("gif");
  });
  it("nome da mídia", () => {
    expect(nomeDaMidia("https://x/a%20b.png?z=1")).toBe("a b.png");
  });
});

describe("resumoSemPrint", () => {
  it("conta quem está sem print e quem é erro", () => {
    const r = resumoSemPrint([
      { tela: { print: null }, printUrl: null },
      { tela: { print: "a" }, printUrl: null },
      { tela: { print: "a" }, printUrl: "https://r2/a.png" },
    ], true);
    expect(r).toEqual({ semPrint: 2, comErro: 1 });
  });
});

describe("corSegura", () => {
  it("aceita cores e recusa o resto", () => {
    expect(corSegura("#2d5bff")).toBe(true);
    expect(corSegura("rgb(1, 2, 3)")).toBe(true);
    expect(corSegura("url(http://x/y)")).toBe(false);
    expect(corSegura("red; background:url(x)")).toBe(false);
  });
});
