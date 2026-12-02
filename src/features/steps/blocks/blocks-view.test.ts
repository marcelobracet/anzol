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
});
