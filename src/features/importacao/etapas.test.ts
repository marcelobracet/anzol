import { describe, expect, it } from "vitest";
import { parseDocument } from "@/features/quiz/document/schema";
import { captura, tela } from "./fixtures";
import { mapearCaptura } from "./mapear";

// Uma tela por captura: o primeiro step mostra o que a regra decidiu.
const mapear1 = (t: ReturnType<typeof tela>) => {
  const { documento } = mapearCaptura(captura([t], []));
  expect(parseDocument(documento).success).toBe(true);
  return documento.steps[0];
};
const botao = (rotulo: string) => ({ rotulo, tag: "button", destino: "interno" as const });
const marcavel = (rotulo: string) => ({ rotulo, tag: "div", destino: "nenhum" as const });

describe("regras tela → etapa", () => {
  it("tela de análise sem botão vira carregamento", () => {
    const etapa = mapear1(tela("a", { textos: ["Analisando suas respostas", "Calculando seu perfil", "Montando seu plano", "73%"] }));
    expect(etapa.type).toBe("loading");
    if (etapa.type !== "loading") return;
    expect(etapa.title).toBe("Analisando suas respostas");
    expect(etapa.messages.map((m) => m.text)).toEqual(["Calculando seu perfil", "Montando seu plano"]);
  });

  it("três caixas dia, mês e ano viram pergunta de data", () => {
    const caixa = (nome: string) => ({ tag: "select", tipo: "select-one", nome, placeholder: "", obrigatorio: true });
    const etapa = mapear1(tela("a", { textos: ["Quando você nasceu?"], campos: [caixa("dia"), caixa("mes"), caixa("ano")] }));
    expect(etapa).toMatchObject({ type: "question", layout: "date", title: "Quando você nasceu?" });
    if (etapa.type === "question") expect(etapa.options).toHaveLength(12);
  });

  it("opções que não mudam de tela e um botão viram escolha múltipla", () => {
    const etapa = mapear1(
      tela("a", { textos: ["Quais áreas quer melhorar?", "Pode marcar mais de uma"], clicaveis: [marcavel("😴 Sono"), marcavel("Energia"), marcavel("Foco"), botao("Continuar")] }),
    );
    expect(etapa).toMatchObject({ type: "question", title: "Quais áreas quer melhorar?", subtitle: "Pode marcar mais de uma", selection: { mode: "multi", min: 1, ctaLabel: "Continuar" } });
    if (etapa.type === "question") expect(etapa.options.map((o) => [o.emoji, o.label])).toEqual([["😴", "Sono"], [undefined, "Energia"], [undefined, "Foco"]]);
  });

  it("campo de peso usa faixas de peso", () => {
    const etapa = mapear1(tela("a", { textos: ["Qual seu peso?"], campos: [{ tag: "input", tipo: "number", nome: "peso", placeholder: "kg", obrigatorio: true }] }));
    if (etapa.type !== "question") throw new Error("esperava pergunta");
    expect(etapa.options[0].label).toBe("Menos de 60 kg");
    expect(etapa.name).toContain("[SEM EQUIVALENTE: campo de número]");
  });

  it("depoimentos viram blocos de citação marcados", () => {
    const etapa = mapear1(
      tela("a", {
        textos: ["O que dizem nossas clientes", "“Em duas semanas já senti diferença no meu sono.”", "— Ana, 34 anos"],
        clicaveis: [botao("Quero também")],
      }),
    );
    if (etapa.type !== "blocks") throw new Error("esperava blocos");
    expect(etapa.blocks.map((b) => b.type)).toEqual(["title", "quote"]);
    expect(etapa.blocks[1]).toMatchObject({ text: "Em duas semanas já senti diferença no meu sono.", author: "Ana, 34 anos" });
    expect(etapa.ctaLabel).toBe("Quero também");
    expect(etapa.name).toContain("[TROCAR]");
  });

  it("tela longa vira blocos com lista em linha do tempo", () => {
    const etapa = mapear1(
      tela("a", {
        textos: ["Como funciona o método", "Veja o que vem por aí:", "✓ Semana 1: ajuste da rotina", "✓ Semana 2: alimentação", "✓ Semana 3: resultados"],
        clicaveis: [botao("Ver meu plano")],
      }),
    );
    if (etapa.type !== "blocks") throw new Error("esperava blocos");
    expect(etapa.blocks.map((b) => b.type)).toEqual(["title", "text", "timeline"]);
    expect(etapa.blocks[2]).toMatchObject({ items: ["Semana 1: ajuste da rotina", "Semana 2: alimentação", "Semana 3: resultados"] });
  });

  it("tela curta com botão continua sendo informação", () => {
    expect(mapear1(tela("a", { textos: ["Você não está sozinha", "Muita gente passa por isso"], clicaveis: [botao("Continuar")] })).type).toBe("info");
  });
});
