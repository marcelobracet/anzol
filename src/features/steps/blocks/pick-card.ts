import type { Answers } from "@/features/runtime/engine";
import type { Block } from "./schema";

type AnswerCard = Extract<Block, { type: "answerCard" }>;

// Conteúdo do card para quem respondeu: a primeira opção escolhida (na ordem da pergunta) que tiver texto.
export function pickCard(block: AnswerCard, answers: Answers, optionOrder: string[] = []) {
  const chosen = block.questionId ? (answers[block.questionId] ?? []) : [];
  const ordered = optionOrder.length ? optionOrder.filter((id) => chosen.includes(id)) : chosen;
  for (const optionId of ordered) {
    const hit = block.byOption.find((v) => v.optionId === optionId);
    if (hit) return hit;
  }
  return block.fallback;
}
