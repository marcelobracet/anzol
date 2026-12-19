import { optionsOf } from "@/features/steps/interactive";
import type { Step } from "@/features/steps/schema";
import type { Answers } from "./engine";

export type InterpolationContext = {
  steps: Step[];
  answers: Answers;
  lead?: { firstName?: string };
};

// {{escopo.chave}} ou {{escopo.chave|texto reserva}} (a reserva vale quando o dado falta).
const VARIABLE = /\{\{\s*([a-zA-Z]+)\.([a-zA-Z0-9_-]+)\s*(?:\|([^{}]*))?\}\}/g;

function answerLabels(stepId: string, ctx: InterpolationContext): string {
  const step = ctx.steps.find((s) => s.id === stepId);
  const question = step && optionsOf(step);
  if (!question) return "";
  const chosen = ctx.answers[stepId] ?? [];
  return question.options
    .filter((o) => chosen.includes(o.id))
    .map((o) => o.label)
    .join(", ");
}

// Variáveis suportadas: {{answer.<stepId>}} e {{lead.firstName}}, com reserva opcional ({{lead.firstName|amiga}}).
// Sem dado e sem reserva, vira vazio.
export function interpolate(text: string, ctx: InterpolationContext): string {
  return text.replace(VARIABLE, (_, scope: string, key: string, fallback?: string) => {
    let value = "";
    if (scope === "answer") value = answerLabels(key, ctx);
    else if (scope === "lead" && key === "firstName") value = ctx.lead?.firstName ?? "";
    return value.trim() !== "" ? value : (fallback?.trim() ?? "");
  });
}
