import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Step } from "../schema";
import { BlockView } from "./blocks-view";
import { Block } from "./schema";

const question = {
  id: "q_skin",
  type: "question",
  name: "Pele",
  title: "Como é sua pele?",
  optionStyle: "card",
  hidden: false,
  layout: "list",
  selection: { mode: "single", autoAdvance: true },
  options: [
    { id: "o_oily", label: "Oleosa", score: 0, tags: [] },
    { id: "o_dry", label: "Seca", score: 0, tags: [] },
  ],
} as Step;

const render = (raw: unknown, answers: Record<string, string[]> = {}) =>
  renderToStaticMarkup(createElement(BlockView, { block: Block.parse(raw), ctx: { steps: [question], answers } }));

describe("BlockView", () => {
  it("card por resposta mostra o texto da opção escolhida", () => {
    const raw = {
      id: "card1",
      type: "answerCard",
      questionId: "q_skin",
      byOption: [{ optionId: "o_dry", title: "Pele seca", body: "Hidrate à noite" }],
      fallback: { title: "Sua pele" },
    };
    expect(render(raw, { q_skin: ["o_dry"] })).toContain("Pele seca");
    expect(render(raw, { q_skin: ["o_oily"] })).toContain("Sua pele");
  });

  it("título interpola a resposta", () => {
    expect(render({ id: "t1abc", type: "title", text: "Pele {{answer.q_skin}}" }, { q_skin: ["o_oily"] })).toContain("Pele Oleosa");
  });

  it("linha do tempo lista os marcos e imagem vazia não renderiza nada", () => {
    const html = render({ id: "tl1a", type: "timeline", items: ["Semana 1", "Semana 2"] });
    expect(html.match(/<li/g)).toHaveLength(2);
    expect(render({ id: "m1ab", type: "media" })).toBe("");
  });

  const img = (id: string) => ({ kind: "image", publicId: id, width: 800, height: 600, alt: id });

  it("título e texto aplicam o estilo e continuam iguais sem ele", () => {
    const plain = render({ id: "t1abc", type: "title", text: "Oi" });
    expect(plain).not.toContain("style=");
    const styled = render({ id: "t1abc", type: "title", text: "Oi", style: { size: 40, color: "#112233", align: "center", font: "lora" } });
    expect(styled).toContain("font-size:40px");
    expect(styled).toContain("color:#112233");
    expect(styled).toContain("text-align:center");
    expect(styled).toContain("var(--q-font-lora)");
    expect(render({ id: "x1abc", type: "text", body: "Corpo", style: { preset: "legenda" } })).toContain("font-size:13px");
  });

  it("texto muda pela resposta e usa o principal sem resposta", () => {
    const raw = { id: "x1abc", type: "text", body: "Padrão", variants: [{ stepId: "q_skin", optionId: "o_dry", text: "Pele seca" }] };
    expect(render(raw, { q_skin: ["o_dry"] })).toContain("Pele seca");
    expect(render(raw, { q_skin: ["o_oily"] })).toContain("Padrão");
    expect(render(raw)).toContain("Padrão");
  });

  it("reserva do lead aparece no texto", () => {
    expect(render({ id: "t1abc", type: "title", text: "Oi {{lead.firstName|amiga}}" })).toContain("Oi amiga");
  });

  it("imagem escolhe a variação pela resposta", () => {
    const raw = { id: "m1abc", type: "media", media: img("padrao"), variants: [{ stepId: "q_skin", optionId: "o_dry", media: img("seca") }] };
    const withCloud = (answers: Record<string, string[]>) =>
      renderToStaticMarkup(createElement(BlockView, { block: Block.parse(raw), ctx: { steps: [question], answers }, cloudName: "demo" }));
    expect(withCloud({ q_skin: ["o_dry"] })).toContain("seca");
    expect(withCloud({ q_skin: ["o_dry"] })).not.toContain("padrao");
    expect(withCloud({})).toContain("padrao");
  });

  it("imagem com estilo usa proporção, cantos e borda", () => {
    const html = renderToStaticMarkup(
      createElement(BlockView, {
        block: Block.parse({ id: "m1abc", type: "media", media: img("a"), aspect: "1:1", radius: 20, border: { width: 3, color: "#ff0000" }, align: "left" }),
        ctx: { steps: [question], answers: {} },
        cloudName: "demo",
      }),
    );
    expect(html).toContain("aspect-ratio:1 / 1");
    expect(html).toContain("border-radius:20px");
    expect(html).toContain("3px solid #ff0000");
    expect(html).toContain("margin-right:auto");
  });
});
