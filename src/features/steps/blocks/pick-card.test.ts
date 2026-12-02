import { describe, expect, it } from "vitest";
import { pickCard } from "./pick-card";
import { Block, BlocksStep } from "./schema";

const card = Block.parse({
  id: "card1",
  type: "answerCard",
  questionId: "q_skin",
  byOption: [
    { optionId: "o_oily", title: "Pele oleosa" },
    { optionId: "o_dry", title: "Pele seca" },
  ],
  fallback: { title: "Sua pele" },
}) as Extract<Block, { type: "answerCard" }>;

describe("pickCard", () => {
  it("usa o conteúdo da opção escolhida", () => {
    expect(pickCard(card, { q_skin: ["o_dry"] }).title).toBe("Pele seca");
  });

  it("sem resposta ou opção sem conteúdo usa o padrão", () => {
    expect(pickCard(card, {}).title).toBe("Sua pele");
    expect(pickCard(card, { q_skin: ["o_mixed"] }).title).toBe("Sua pele");
  });

  it("várias escolhas seguem a ordem das opções da pergunta", () => {
    expect(pickCard(card, { q_skin: ["o_dry", "o_oily"] }, ["o_oily", "o_dry"]).title).toBe("Pele oleosa");
  });

  it("card sem pergunta escolhida usa o padrão", () => {
    expect(pickCard({ ...card, questionId: undefined }, { q_skin: ["o_dry"] }).title).toBe("Sua pele");
  });
});

describe("BlocksStep", () => {
  it("aceita etapa com blocos e aplica o ícone padrão", () => {
    const step = BlocksStep.parse({
      id: "step1",
      type: "blocks",
      name: "Dicas",
      ctaLabel: "Continuar",
      blocks: [{ id: "b1abc", type: "card", title: "Dica" }],
    });
    expect(step.blocks[0]).toMatchObject({ icon: "sparkles" });
  });

  it("recusa tipo de bloco desconhecido", () => {
    const parsed = BlocksStep.safeParse({ id: "step1", type: "blocks", name: "x", ctaLabel: "ok", blocks: [{ id: "b1abc", type: "foo" }] });
    expect(parsed.success).toBe(false);
  });
});
