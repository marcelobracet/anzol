import { describe, expect, it } from "vitest";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { parseDocument } from "@/features/quiz/document/schema";
import type { MidiaAnzol } from "./etapas";
import { captura, tela } from "./fixtures";
import { mapearCaptura } from "./mapear";

const comCheckout = (c: ReturnType<typeof captura>, ...telas: string[]) => {
  c.grafo.nos.push({ id: "checkout", tipo: "checkout", dominio: "pay.exemplo.com" });
  for (const t of telas) c.grafo.arestas.push({ de: t, para: "checkout", rotulo: "Quero meu plano", acao: "continuar" });
  return c;
};
const imagem = (publicId: string): MidiaAnzol => ({ kind: "image", publicId, width: 600, height: 400, alt: "" });

describe("resultado", () => {
  it("tela que leva ao checkout vira resultado", () => {
    const c = comCheckout(captura([tela("fim", { textos: ["Seu plano está pronto", "Feito para você"], clicaveis: [{ rotulo: "Quero meu plano", tag: "a", destino: "checkout" }] })], []), "fim");
    const etapa = mapearCaptura(c).documento.steps[0];
    expect(etapa).toMatchObject({ type: "result", fallback: { title: "Seu plano está pronto", body: "Feito para você" }, ctaLabel: "Quero meu plano" });
  });

  it("'descubra seu perfil' na abertura continua informação", () => {
    const c = captura([tela("a", { textos: ["Descubra seu perfil"], clicaveis: [{ rotulo: "Começar", tag: "button", destino: "interno" }] }), tela("b", { textos: ["Fim"] })], [["a", "b"]]);
    expect(mapearCaptura(c).documento.steps[0].type).toBe("info");
  });

  it("resultados de ramos viram variantes por tag na opção que leva até eles", () => {
    const c = comCheckout(
      captura(
        [
          tela("pele", { textos: ["Como é sua pele?"] }),
          tela("oleosa", { textos: ["Seu resultado: pele oleosa", "Controle o brilho"] }),
          tela("seca", { textos: ["Seu resultado: pele seca", "Hidrate mais"] }),
        ],
        [["pele", "oleosa", "💧 Oleosa", "opcao"], ["pele", "seca", "🌵 Seca", "opcao"]],
      ),
      "oleosa",
      "seca",
    );
    const { documento, relatorio } = mapearCaptura(c);
    expect(parseDocument(documento).success).toBe(true);
    expect(documento.steps.map((s) => s.type)).toEqual(["question", "result"]);

    const [pergunta, resultado] = documento.steps;
    if (pergunta.type !== "question" || resultado.type !== "result") throw new Error("tipos errados");
    expect(resultado.hidden).toBe(false);
    expect(resultado.name).not.toContain("SEM EQUIVALENTE");
    expect(resultado.fallback.title).toBe("Seu resultado: pele oleosa");
    expect(resultado.variants).toEqual([expect.objectContaining({ title: "Seu resultado: pele seca", when: { type: "tag", tag: "seca", minCount: 1 } })]);
    expect(pergunta.options.find((o) => o.label === "Seca")?.tags).toEqual(["seca"]);
    expect(relatorio).toHaveLength(2);
    expect(validateForPublish(documento).filter((i) => i.code === "playbook-marker")).toEqual([]);
  });
});

describe("mídias enviadas", () => {
  it("entram na etapa e a marcação [IMG] continua", () => {
    const c = captura([tela("a", { textos: ["Antes e depois"], midias: ["https://cdn/x.jpg"] })], [], {
      midias: [{ url: "https://cdn/x.jpg", tipo: "imagem", largura: 600, altura: 400, arquivo: "x.jpg", bytes: 1, telas: ["a"] }],
    });
    const etapa = mapearCaptura(c, { midias: new Map([["https://cdn/x.jpg", imagem("anzol/importacao/x")]]) }).documento.steps[0];
    expect(etapa).toMatchObject({ type: "info", media: { publicId: "anzol/importacao/x" } });
    expect(etapa.name).toContain("[IMG: 01-x]");
  });

  it("prova social com duas fotos vira etapa de prova social sem consentimento", () => {
    const urls = ["https://cdn/a.jpg", "https://cdn/b.jpg"];
    const c = captura([tela("p", { textos: ["Mais de 10 mil clientes"], midias: urls, clicaveis: [{ rotulo: "Continuar", tag: "button", destino: "interno" }] })], [], {
      midias: urls.map((url) => ({ url, tipo: "imagem" as const, largura: 1, altura: 1, arquivo: null, bytes: 1, telas: ["p"] })),
    });
    const { documento } = mapearCaptura(c, { midias: new Map(urls.map((u, i) => [u, imagem(`foto${i}`)])) });
    const etapa = documento.steps[0];
    if (etapa.type !== "socialProof") throw new Error("esperava prova social");
    expect(etapa.items.map((i) => [i.image.publicId, i.consentConfirmed])).toEqual([["foto0", false], ["foto1", false]]);
    expect(etapa.name).toContain("[TROCAR]");
  });
});
