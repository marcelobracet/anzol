import { INTERACTIVE_BLOCK_TYPES, type Block, type BlocksStep, type InteractiveBlockType } from "./blocks/schema";
import type { LeadFormCore } from "./lead-form/schema";
import type { LoadingCore } from "./loading/schema";
import type { OfferTimerCore } from "./offer-timer/schema";
import type { QuestionCore } from "./question/schema";
import type { ResultCore } from "./result/schema";
import type { Step } from "./schema";
import type { VideoMedia } from "./shared/primitives";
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

// Texto do botão principal da etapa de blocos: o primeiro Botão que avança, o automático ou "Continuar".
export function mainButtonLabel(step: BlocksStep): string {
  const button = step.blocks.find((b): b is Extract<Block, { type: "button" }> => b.type === "button" && b.action.type === "advance");
  return button?.label ?? step.ctaLabel ?? "Continuar";
}

// O bloco interativo da etapa de blocos (no máximo um).
type InteractiveBlock = Extract<Block, { type: InteractiveBlockType }>;
export function interactiveBlockOf(step: BlocksStep): InteractiveBlock | undefined {
  return step.blocks.find((b): b is InteractiveBlock => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type));
}

// Os campos do player no bloco de vídeo (sem o arquivo, o estilo e as regras do bloco).
export function videoCore(block: Extract<Block, { type: "video" }>): VslCore {
  const { banner, bannerStyle, pauseScreen, unmuteButton, aspect, accentColor, pageBackground, progressBar, cta, toast, liveViewers } = block;
  return { banner, bannerStyle, pauseScreen, unmuteButton, aspect, accentColor, pageBackground, progressBar, cta, toast, liveViewers };
}

// Vídeo do bloco ou da etapa VSL: o arquivo em si ficou fora do Core.
export function videoMediaOf(step: Step): VideoMedia | undefined {
  if (step.type === "vsl") return step.video;
  if (step.type !== "blocks") return undefined;
  const block = interactiveBlockOf(step);
  return block?.type === "video" ? block.video : undefined;
}

function blocksInteractive(step: BlocksStep): Interactive | undefined {
  const block = interactiveBlockOf(step);
  if (!block) return undefined;
  switch (block.type) {
    case "leadForm":
      return { kind: "leadForm", core: { fields: block.fields, consent: block.consent, ctaLabel: mainButtonLabel(step) } };
    case "loading":
      return { kind: "loading", core: { messages: block.messages } };
    case "timer":
      return { kind: "timer", core: { offerId: block.offerId, expiredText: block.expiredText, ctaLabel: mainButtonLabel(step) } };
    case "result":
      return { kind: "result", core: { variants: block.variants, fallback: block.fallback, voiceNote: block.voiceNote, ctaLabel: mainButtonLabel(step) } };
    case "video":
      return { kind: "video", core: videoCore(block) };
    case "options":
      break;
  }
  // O bloco não guarda o texto do botão: quem lê o Core recebe o do Botão principal.
  const { prompt, footnote, optionStyle, selection, layout, date, options } = block;
  const core: QuestionCore = {
    prompt,
    footnote,
    optionStyle,
    layout,
    date,
    options,
    selection: selection.mode === "multi" ? { ...selection, ctaLabel: mainButtonLabel(step) } : selection,
  };
  return { kind: "options", core };
}

/**
 * Devolve o núcleo interativo da etapa, ou `undefined` se ela não tem.
 * Nas etapas antigas é a própria etapa; na de blocos, o bloco interativo.
 */
export function interactiveOf(step: Step): Interactive | undefined {
  switch (step.type) {
    case "blocks":
      return blocksInteractive(step);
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

const stripMarks = (text: string) => text.replace(/==|\*\*/g, "").trim();

/**
 * Título da etapa para relatórios e listas. Em Blocos, o primeiro bloco Título, sem marcas de formatação.
 * Sem título, `undefined`: quem chama usa o nome interno.
 */
export function titleOf(step: Step): string | undefined {
  if (step.type === "blocks") {
    const title = step.blocks.find((b) => b.type === "title");
    if (title?.type === "title") return stripMarks(title.text) || undefined;
    // Sem bloco Título: o do contador ou o do resultado padrão.
    const block = interactiveBlockOf(step);
    if (block?.type === "timer") return block.title || undefined;
    if (block?.type === "result") return block.fallback.title || undefined;
    return undefined;
  }
  return "title" in step && typeof step.title === "string" && step.title ? step.title : undefined;
}

// Tipo que vai ao GA4 em step_type: a etapa convertida manda o tipo equivalente, para os relatórios por tipo não quebrarem.
const GA_KIND: Record<Interactive["kind"], string> = { options: "question", leadForm: "leadForm", loading: "loading", video: "vsl", timer: "offerTimer", result: "result" };
export function gaStepType(step: Step): string {
  if (step.type !== "blocks") return step.type;
  const interactive = interactiveOf(step);
  return interactive ? GA_KIND[interactive.kind] : "blocks";
}

// Ofertas que a etapa usa: contador, botão de compra do vídeo e botões de checkout.
export function offersOf(step: Step): string[] {
  const ids = new Set<string>();
  const timer = timerOf(step);
  if (timer) ids.add(timer.offerId);
  const video = videoOf(step);
  if (video) ids.add(video.cta.offerId);
  if (step.type === "blocks") {
    for (const b of step.blocks) if (b.type === "button" && b.action.type === "checkout") ids.add(b.action.offerId);
  }
  return [...ids];
}
