import { optionsOf } from "@/features/steps/interactive";
import type { Step } from "@/features/steps/schema";

export type VariableOption = { token: string; label: string; group: "lead" | "answer" };

// Dados que o texto da etapa pode usar: o lead e a resposta de cada pergunta que vem antes dela.
export function availableVariables(steps: Step[], currentStepId: string): VariableOption[] {
  const list: VariableOption[] = [{ token: "lead.firstName", label: "Primeiro nome", group: "lead" }];
  const at = steps.findIndex((s) => s.id === currentStepId);
  const before = at < 0 ? steps : steps.slice(0, at);
  for (const step of before) {
    if (optionsOf(step)) list.push({ token: `answer.${step.id}`, label: `Resposta: ${step.name}`, group: "answer" });
  }
  return list;
}

// "lead.firstName" + "amiga" -> {{lead.firstName|amiga}}
export function variableMarkup(token: string, fallback: string): string {
  const reserve = fallback.replace(/[{}|]/g, "").trim();
  return `{{${token}${reserve ? `|${reserve}` : ""}}}`;
}
