import type { LeadFormCore } from "./lead-form/schema";
import type { LoadingCore } from "./loading/schema";
import type { OfferTimerCore } from "./offer-timer/schema";
import type { QuestionCore } from "./question/schema";
import type { ResultCore } from "./result/schema";
import type { Step } from "./schema";
import type { VslCore } from "./vsl/schema";

// O núcleo interativo de uma etapa: o que a pessoa responde, preenche ou assiste.
// `kind` segue os nomes dos futuros blocos interativos (docs/blocos-interativos.md).
export type Interactive =
  | { kind: "options"; core: QuestionCore }
  | { kind: "leadForm"; core: LeadFormCore }
  | { kind: "loading"; core: LoadingCore }
  | { kind: "video"; core: VslCore }
  | { kind: "timer"; core: OfferTimerCore }
  | { kind: "result"; core: ResultCore };

/**
 * Devolve o núcleo interativo da etapa, ou `undefined` se ela não tem.
 * Hoje só as etapas antigas têm; a etapa de blocos passará a devolver o do seu bloco interativo.
 */
export function interactiveOf(step: Step): Interactive | undefined {
  switch (step.type) {
    case "question":
      return { kind: "options", core: step };
    case "leadForm":
      return { kind: "leadForm", core: step };
    case "loading":
      return { kind: "loading", core: step };
    case "vsl":
      return { kind: "video", core: step };
    case "offerTimer":
      return { kind: "timer", core: step };
    case "result":
      return { kind: "result", core: step };
    default:
      return undefined;
  }
}

export const optionsOf = (step: Step): QuestionCore | undefined => {
  const i = interactiveOf(step);
  return i?.kind === "options" ? i.core : undefined;
};
export const videoOf = (step: Step): VslCore | undefined => {
  const i = interactiveOf(step);
  return i?.kind === "video" ? i.core : undefined;
};
export const timerOf = (step: Step): OfferTimerCore | undefined => {
  const i = interactiveOf(step);
  return i?.kind === "timer" ? i.core : undefined;
};
