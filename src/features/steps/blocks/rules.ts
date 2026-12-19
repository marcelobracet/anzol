import type { Answers } from "@/features/runtime/engine";
import type { Block, ColumnBlock } from "./schema";
import type { BlockRules } from "./style";

type WithRules = { rules?: BlockRules | Omit<BlockRules, "when"> };

// Regra por resposta: aparece se a pessoa marcou qualquer uma das opções. Sem resposta, não aparece.
export function matchesAnswer(rules: WithRules["rules"], answers: Answers): boolean {
  const when = rules && "when" in rules ? rules.when : undefined;
  if (!when) return true;
  const chosen = answers[when.stepId] ?? [];
  return when.optionIds.some((id) => chosen.includes(id));
}

// Regra por tempo: `elapsed` é quanto tempo a etapa está aberta, em segundos.
export const delayPassed = (rules: WithRules["rules"], elapsed: number): boolean => !rules?.delaySec || elapsed >= rules.delaySec;

export const isVisible = (block: WithRules, answers: Answers, elapsed: number) => matchesAnswer(block.rules, answers) && delayPassed(block.rules, elapsed);

// Os blocos da etapa e os de dentro das colunas, na ordem da página.
export const withColumns = (blocks: readonly Block[]): (Block | ColumnBlock)[] => blocks.flatMap<Block | ColumnBlock>((b) => (b.type === "columns" ? [b, ...b.columns.flat()] : [b]));

export const maxDelay = (blocks: readonly WithRules[]) => blocks.reduce((max, b) => Math.max(max, b.rules?.delaySec ?? 0), 0);

export const hasRules = (block: Block | ColumnBlock) => Boolean("rules" in block && block.rules && ((("when" in block.rules) && block.rules.when) || block.rules.delaySec));

// Botões que avançam e que a regra por resposta deixa aparecer. Esperar `delaySec` não conta como sumir.
export function advanceButtons(blocks: readonly Block[], answers: Answers) {
  return blocks.filter((b): b is Extract<Block, { type: "button" }> => b.type === "button" && b.action.type === "advance" && matchesAnswer(b.rules, answers));
}

/**
 * O botão automático da etapa aparece quando nenhum bloco Botão que avança pode aparecer:
 * assim a pessoa nunca fica presa.
 */
export function showsAutoButton(blocks: readonly Block[], answers: Answers): boolean {
  if (advanceButtons(blocks, answers).length > 0) return false;
  return interactiveWantsButton(blocks);
}

// Tabela da spec: sem bloco Botão, quem pede o botão automático.
export function interactiveWantsButton(blocks: readonly Block[]): boolean {
  const options = blocks.find((b) => b.type === "options");
  if (options?.type === "options") {
    // Toque único que avança sozinho não precisa de botão; data e múltipla precisam.
    return !(options.selection.mode === "single" && options.selection.autoAdvance && options.layout !== "date");
  }
  // Carregamento avança sozinho. O vídeo tem o próprio botão de compra (cta), que aparece no tempo certo.
  return !blocks.some((b) => b.type === "loading" || b.type === "video");
}
