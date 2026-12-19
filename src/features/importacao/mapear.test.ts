import { describe, expect, it } from "vitest";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { parseDocument } from "@/features/quiz/document/schema";
import { captura, tela } from "./fixtures";
import { mapearCaptura, mapearTelas } from "./mapear";

describe("mapearTelas", () => {
  const funil = captura(
    [
      tela("inicio", { titulo: "Boas-vindas", textos: ["Descubra seu perfil", "Leva 1 minuto"], clicaveis: [{ rotulo: "Começar", tag: "button", destino: "interno" }] }),
      tela("objetivo", { titulo: "Objetivo", textos: ["Qual seu objetivo?", "🔥 Emagrecer", "💪 Ganhar massa"] }),
      tela("contato", {
        titulo: "Contato",
        textos: ["Para onde enviamos?"],
        campos: [
          { tag: "input", tipo: "email", nome: "email", placeholder: "seu@email.com", obrigatorio: true },
          { tag: "input", tipo: "text", nome: "nome", placeholder: "Seu nome", obrigatorio: false },
        ],
        clicaveis: [{ rotulo: "Ver resultado", tag: "button", destino: "interno" }],
      }),
    ],
    [
      ["inicio", "objetivo", "Começar"],
      ["objetivo", "contato", "🔥 Emagrecer", "opcao"],
      ["objetivo", "contato", "💪 Ganhar massa", "opcao"],
      ["contato", "checkout", "Ver resultado", "formulario"],
    ],
    { cores: [{ valor: "#0B0B0F", usos: 40 }, { valor: "#FFFFFF", usos: 30 }, { valor: "#E11D48", usos: 10 }], fontes: [{ familia: "Montserrat", usos: 20 }] },
  );

  it("gera um documento válido com info, pergunta e formulário", () => {
    const { documento } = mapearTelas(funil);
    expect(parseDocument(documento).success).toBe(true);
    expect(documento.steps.map((s) => s.type)).toEqual(["info", "question", "leadForm"]);
  });

  it("monta a pergunta com emoji separado e escolha única", () => {
    const pergunta = mapearTelas(funil).documento.steps[1];
    if (pergunta.type !== "question") throw new Error("esperava pergunta");
    expect(pergunta.title).toBe("Qual seu objetivo?");
    expect(pergunta.selection).toEqual({ mode: "single", autoAdvance: true });
    expect(pergunta.options.map((o) => [o.emoji, o.label])).toEqual([["🔥", "Emagrecer"], ["💪", "Ganhar massa"]]);
  });

  it("liga só os campos encontrados no formulário", () => {
    const form = mapearTelas(funil).documento.steps[2];
    if (form.type !== "leadForm") throw new Error("esperava formulário");
    expect(form.fields.email).toMatchObject({ enabled: true, required: true });
    expect(form.fields.name).toMatchObject({ enabled: true, required: false });
    expect(form.fields.phone.enabled).toBe(false);
    expect(form.ctaLabel).toBe("Ver resultado");
  });

  it("tira o tema das cores e da fonte capturadas", () => {
    const { documento, avisos } = mapearTelas(funil);
    expect(documento.theme.colors).toMatchObject({ background: "#0B0B0F", text: "#FFFFFF", primary: "#E11D48" });
    expect(documento.theme.font).toBe("poppins");
    expect(avisos.some((a) => a.includes("Montserrat"))).toBe(true);
  });

  it("um funil sem marcações pode ser publicado", () => {
    const { documento, relatorio } = mapearTelas(funil);
    expect(relatorio.every((r) => r.marcacoes.length === 0)).toBe(true);
    expect(validateForPublish(documento).filter((i) => i.code === "playbook-marker")).toEqual([]);
  });

  it("ramo vira etapa oculta e marcada, que trava a publicação", () => {
    const c = captura(
      [tela("a", { textos: ["Já treina?"] }), tela("extra", { textos: ["Há quanto tempo?"] }), tela("fim", { textos: ["Pronto"] })],
      [["a", "extra", "Sim", "opcao"], ["a", "fim", "Não", "opcao"], ["extra", "fim"]],
    );
    const { documento, relatorio } = mapearTelas(c);
    const ramo = documento.steps[1];
    expect(ramo.hidden).toBe(true);
    expect(ramo.name).toContain('[SEM EQUIVALENTE: ramo de "Sim"]');
    expect(relatorio[1].situacao).toBe("sem_suporte");
    expect(validateForPublish(documento)).toContainEqual(expect.objectContaining({ code: "playbook-marker", stepId: ramo.id }));
  });

  it("imagem da tela vira marcação [IMG]", () => {
    const c = captura([tela("a", { textos: ["Antes e depois"], midias: ["https://cdn/x.jpg"] })], [], {
      midias: [{ url: "https://cdn/x.jpg", tipo: "imagem", largura: 600, altura: 400, arquivo: "antes-depois.jpg", bytes: 1000, telas: ["a"] }],
    });
    expect(mapearTelas(c).documento.steps[0].name).toMatch(/\[IMG: 01-antes-depois\]/);
  });

  it("campo de número vira pergunta com faixas marcada", () => {
    const c = captura([tela("idade", { textos: ["Qual sua idade?"], campos: [{ tag: "input", tipo: "number", nome: "idade", placeholder: "", obrigatorio: true }] })], []);
    const etapa = mapearTelas(c).documento.steps[0];
    if (etapa.type !== "question") throw new Error("esperava pergunta");
    expect(etapa.options.map((o) => o.label)).toEqual(["18–24", "25–34", "35–44", "45–54", "55+"]);
    expect(etapa.name).toContain("[SEM EQUIVALENTE: campo de número]");
  });

  it("prova social vira info marcada [TROCAR]", () => {
    const c = captura([tela("prova", { textos: ["Mais de 50 mil pessoas já fizeram ★★★★★"] })], []);
    expect(mapearTelas(c).documento.steps[0].name).toContain("[TROCAR]");
  });

  it("nome longo é cortado sem perder as marcações", () => {
    const c = captura([tela("a", { titulo: "x".repeat(120), textos: ["Oi"], midias: ["https://cdn/y.png"] })], [], {
      midias: [{ url: "https://cdn/y.png", tipo: "imagem", largura: 1, altura: 1, arquivo: "y.png", bytes: 1, telas: ["a"] }],
    });
    const nome = mapearTelas(c).documento.steps[0].name;
    expect(nome.length).toBeLessThanOrEqual(80);
    expect(nome).toMatch(/\[IMG: 01-y\]$/);
  });

  it("recusa captura sem telas", () => {
    expect(() => mapearTelas(captura([], []))).toThrow(/sem telas/);
  });
});

describe("mapearCaptura (tudo nasce em blocos)", () => {
  it("converte cada etapa no fim, mantendo stepId e o tipo original no relatório", () => {
    const funil = captura(
      [
        tela("inicio", { titulo: "Boas-vindas", textos: ["Descubra seu perfil"], clicaveis: [{ rotulo: "Começar", tag: "button", destino: "interno" }] }),
        tela("objetivo", { titulo: "Objetivo", textos: ["Qual seu objetivo?", "🔥 Emagrecer", "💪 Ganhar massa"] }),
      ],
      [
        ["inicio", "objetivo", "Começar"],
        ["objetivo", "checkout", "🔥 Emagrecer", "opcao"],
        ["objetivo", "checkout", "💪 Ganhar massa", "opcao"],
      ],
    );
    const antigos = mapearTelas(funil);
    const { documento, relatorio } = mapearCaptura(funil);
    expect(documento.steps.every((s) => s.type === "blocks")).toBe(true);
    expect(documento.steps.length).toBe(antigos.documento.steps.length);
    for (const item of relatorio) expect(documento.steps.some((s) => s.id === item.stepId)).toBe(true);
    expect(relatorio.map((r) => r.tipo)).toEqual(antigos.relatorio.map((r) => r.tipo));
    expect(relatorio.some((r) => r.tipo !== "blocks")).toBe(true);
  });
});
