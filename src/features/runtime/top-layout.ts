import { inScope, type TopBlock } from "@/features/quiz/document/top";
import type { Step } from "@/features/steps/schema";

// Seção da etapa: o último nome definido nela ou antes dela.
export function sectionAt(steps: readonly Step[], index: number): string | undefined {
  for (let i = Math.min(index, steps.length - 1); i >= 0; i--) {
    const name = steps[i].section;
    if (name) return name;
  }
  return undefined;
}

export type ProgressPart = { name?: string; fill: number };

/**
 * Barra em partes: cada seção é uma parte; as etapas antes da primeira seção formam uma parte sem nome.
 * As partes de antes ficam cheias, a atual enche com (posição na seção + 1) / etapas da seção.
 */
export function progressParts(steps: readonly Step[], index: number): ProgressPart[] {
  const groups: { name?: string; from: number; to: number }[] = [];
  steps.forEach((_, i) => {
    const name = sectionAt(steps, i);
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.to = i;
    else groups.push({ name, from: i, to: i });
  });
  return groups.map((g) => ({
    name: g.name,
    fill: index > g.to ? 1 : index < g.from ? 0 : (index - g.from + 1) / (g.to - g.from + 1),
  }));
}

// Ordem do topo: a da lista; voltar e progresso que faltarem entram no fim, nessa ordem, com a aparência de hoje.
export function topOrder(top: readonly TopBlock[]): TopBlock[] {
  const list = [...top];
  if (!list.some((t) => t.type === "back")) list.push({ type: "back", center: "auto" });
  if (!list.some((t) => t.type === "progress")) list.push({ type: "progress", shape: "continuous" });
  return list;
}

export type TopContext = {
  step: Step;
  steps: readonly Step[];
  showProgress: boolean;
  allowBack: boolean;
  vslPage: boolean;
};

// Um elemento aparece quando a chave geral, o escopo e a regra da etapa deixam.
export function topVisible(block: TopBlock, ctx: TopContext): boolean {
  switch (block.type) {
    case "notice":
      return block.enabled && inScope(block.scope, ctx.step.id);
    case "back":
      return !ctx.vslPage; // a linha fica; o escopo e allowBack decidem só o botão
    case "progress":
      return ctx.showProgress && !ctx.vslPage && inScope(block.scope, ctx.step.id);
  }
}

// Em quantas etapas o elemento de fato aparece (para o texto "em 52 de 55 etapas" do editor).
export function scopeCount(block: TopBlock, steps: readonly Step[]): number {
  return steps.filter((s) => inScope(block.scope, s.id)).length;
}

export const usesSections = (steps: readonly Step[]) => steps.some((s) => s.section);
