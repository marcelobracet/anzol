import type { Step } from "../schema";
import { newId, StepBase } from "../shared/primitives";
import type { Block, BlocksStep } from "./schema";
import type { BlockStyle } from "./style";

export type Conversion = { step: BlocksStep; notes: string[] };

// Os campos comuns a toda etapa (id, nome, oculta, fundo e o que mais o StepBase tiver) passam iguais.
function base(step: Step): Omit<BlocksStep, "type" | "blocks"> {
  const record = step as unknown as Record<string, unknown>;
  const kept = Object.keys(StepBase.shape).filter((key) => record[key] !== undefined);
  return Object.fromEntries(kept.map((key) => [key, record[key]])) as Omit<BlocksStep, "type" | "blocks">;
}

const block = <B extends Block>(b: Omit<B, "id">): B => ({ id: newId(), ...b }) as B;
const footer: BlockStyle = { position: { mode: "rodape" } };
// O botão de hoje fica preso embaixo: o bloco Botão convertido também.
const button = (label?: string): Block => block({ type: "button", ...(label ? { label } : {}), action: { type: "advance" }, style: footer } as Omit<Extract<Block, { type: "button" }>, "id">);

// Sinais que o rich-text reconhece. Em campo que era texto puro, eles passariam a formatar.
const RICH_MARKS = /\*\*[^*]+\*\*|==[^=]+==/;
function plainToRich(field: string, text: string | undefined, notes: string[]) {
  if (text && RICH_MARKS.test(text)) notes.push(`${field}: os sinais ** e == passam a formatar o texto.`);
}

function fromQuestion(step: Extract<Step, { type: "question" }>): Conversion {
  const notes: string[] = [];
  const blocks: Block[] = [];
  const withBadge = Boolean(step.badge);
  if (step.badge) {
    plainToRich("Selo", undefined, notes);
    blocks.push(block({ type: "badge", text: step.badge, placement: "flow" } as Omit<Extract<Block, { type: "badge" }>, "id">));
  }
  blocks.push(block({ type: "title", text: step.title, ...(withBadge ? { style: { size: 30, weight: 800, align: "center" } } : {}) } as Omit<Extract<Block, { type: "title" }>, "id">));
  if (step.subtitle) {
    blocks.push(
      block({ type: "text", body: step.subtitle, style: withBadge ? { size: 18, lineHeight: 1.5, align: "center" } : { lineHeight: 1.5 } } as Omit<Extract<Block, { type: "text" }>, "id">),
    );
  }
  // A legenda sem imagem não aparece hoje; o bloco guarda a legenda e continua sem mostrar.
  if (step.media || step.mediaCaption) {
    blocks.push(
      block({
        type: "media",
        ...(step.media ? { media: step.media } : {}),
        align: "center",
        ...(step.mediaCaption ? { caption: step.mediaCaption, style: { align: "center" } } : {}),
      } as Omit<Extract<Block, { type: "media" }>, "id">),
    );
  }
  const { prompt, footnote, optionStyle, layout, date, options, selection } = step;
  blocks.push(
    block({
      type: "options",
      ...(prompt ? { prompt } : {}),
      ...(footnote ? { footnote } : {}),
      optionStyle,
      layout,
      ...(date ? { date } : {}),
      options,
      selection: selection.mode === "multi" ? { mode: "multi", min: selection.min, ...(selection.max !== undefined ? { max: selection.max } : {}) } : selection,
    } as Omit<Extract<Block, { type: "options" }>, "id">),
  );
  if (selection.mode === "multi") blocks.push(button(selection.ctaLabel));
  else if (!selection.autoAdvance || layout === "date") blocks.push(button());
  return { step: { ...base(step), type: "blocks", blocks }, notes };
}

type B<T extends Block["type"]> = Omit<Extract<Block, { type: T }>, "id">;

function fromLoading(step: Extract<Step, { type: "loading" }>): Conversion {
  const notes: string[] = [];
  plainToRich("Título", step.title, notes);
  const blocks: Block[] = [];
  if (step.media) blocks.push(block<Extract<Block, { type: "media" }>>({ type: "media", media: step.media } as B<"media">));
  blocks.push(block<Extract<Block, { type: "title" }>>({ type: "title", text: step.title, style: { align: "center" } } as B<"title">));
  blocks.push(block<Extract<Block, { type: "loading" }>>({ type: "loading", messages: step.messages } as B<"loading">));
  // Carregamento é centralizado na altura da tela.
  return { step: { ...base(step), type: "blocks", verticalAlign: "center", blocks }, notes };
}

function fromLeadForm(step: Extract<Step, { type: "leadForm" }>): Conversion {
  const notes: string[] = [];
  plainToRich("Título", step.title, notes);
  plainToRich("Subtítulo", step.subtitle, notes);
  const blocks: Block[] = [block<Extract<Block, { type: "title" }>>({ type: "title", text: step.title } as B<"title">)];
  if (step.subtitle) blocks.push(block<Extract<Block, { type: "text" }>>({ type: "text", body: step.subtitle, style: { lineHeight: 1.5 } } as B<"text">));
  blocks.push(block<Extract<Block, { type: "leadForm" }>>({ type: "leadForm", fields: step.fields, ...(step.consent ? { consent: step.consent } : {}) } as B<"leadForm">));
  blocks.push(button(step.ctaLabel));
  return { step: { ...base(step), type: "blocks", blocks }, notes };
}

function fromOfferTimer(step: Extract<Step, { type: "offerTimer" }>): Conversion {
  const blocks: Block[] = [
    block<Extract<Block, { type: "timer" }>>({ type: "timer", offerId: step.offerId, title: step.title, expiredText: step.expiredText } as B<"timer">),
    button(step.ctaLabel),
  ];
  return { step: { ...base(step), type: "blocks", verticalAlign: "center", blocks }, notes: [] };
}

function fromInfo(step: Extract<Step, { type: "info" }>): Conversion {
  const blocks: Block[] = [];
  if (step.media) blocks.push(block<Extract<Block, { type: "media" }>>({ type: "media", media: step.media } as B<"media">));
  blocks.push(block<Extract<Block, { type: "title" }>>({ type: "title", text: step.title } as B<"title">));
  if (step.voiceNote) blocks.push(block<Extract<Block, { type: "voiceNote" }>>({ type: "voiceNote", voiceNote: step.voiceNote } as B<"voiceNote">));
  if (step.body) blocks.push(block<Extract<Block, { type: "text" }>>({ type: "text", body: step.body } as B<"text">));
  // A imagem de baixo é do R2, só com URL: vai em externalImage, que o bloco usa quando não há mídia.
  if (step.below?.imageUrl) {
    const externalImage = { url: step.below.imageUrl, ...(step.below.imageAlt ? { alt: step.below.imageAlt } : {}) };
    blocks.push(block<Extract<Block, { type: "media" }>>({ type: "media", externalImage } as B<"media">));
  }
  if (step.below?.text) blocks.push(block<Extract<Block, { type: "text" }>>({ type: "text", body: step.below.text } as B<"text">));
  blocks.push(button(step.ctaLabel));
  return { step: { ...base(step), type: "blocks", blocks }, notes: [] };
}

function fromSocialProof(step: Extract<Step, { type: "socialProof" }>): Conversion {
  const notes: string[] = [];
  plainToRich("Título", step.title, notes);
  const blocks: Block[] = [];
  if (step.title) blocks.push(block<Extract<Block, { type: "title" }>>({ type: "title", text: step.title } as B<"title">));
  blocks.push(block<Extract<Block, { type: "testimonials" }>>({ type: "testimonials", layout: step.layout, items: step.items } as B<"testimonials">));
  blocks.push(button(step.ctaLabel));
  return { step: { ...base(step), type: "blocks", blocks }, notes };
}

function fromResult(step: Extract<Step, { type: "result" }>): Conversion {
  const result = { type: "result", variants: step.variants, fallback: step.fallback, ...(step.voiceNote ? { voiceNote: step.voiceNote } : {}) };
  // Na última etapa o botão que avança não aparece, como hoje.
  return { step: { ...base(step), type: "blocks", blocks: [block<Extract<Block, { type: "result" }>>(result as B<"result">), button(step.ctaLabel)] }, notes: [] };
}

function fromVsl(step: Extract<Step, { type: "vsl" }>): Conversion {
  const notes: string[] = [];
  plainToRich("Headline", step.headline, notes);
  plainToRich("Descrição", step.subheadline, notes);
  if (step.liveViewers.enabled && (step.headline || step.subheadline)) notes.push("“N assistindo agora” passa a ficar junto do vídeo, abaixo do título.");
  const blocks: Block[] = [];
  if (step.headline) blocks.push(block<Extract<Block, { type: "title" }>>({ type: "title", text: step.headline, style: { size: 24, weight: 800, align: "center" } } as B<"title">));
  if (step.subheadline) blocks.push(block<Extract<Block, { type: "text" }>>({ type: "text", body: step.subheadline, style: { align: "center" } } as B<"text">));
  const { banner, bannerStyle, pauseScreen, unmuteButton, aspect, accentColor, pageBackground, progressBar, cta, toast, liveViewers, video } = step;
  const optional = Object.fromEntries(Object.entries({ banner, accentColor, pageBackground, video }).filter(([, v]) => v !== undefined));
  // O botão de compra é o cta do vídeo (com showAt): não vira bloco Botão.
  blocks.push(block<Extract<Block, { type: "video" }>>({ type: "video", ...optional, bannerStyle, pauseScreen, unmuteButton, aspect, progressBar, cta, toast, liveViewers } as B<"video">));
  return { step: { ...base(step), type: "blocks", blocks }, notes };
}

/**
 * "Converter em Blocos": mesma etapa (mesmo stepId e ids de opções), agora montada com blocos.
 * Pura: não mexe na entrada. Etapa de blocos volta igual. Tipos ainda sem bloco equivalente devolvem `undefined`.
 */
export function convertToBlocks(step: Step): Conversion | undefined {
  switch (step.type) {
    case "blocks":
      return { step, notes: [] };
    case "question":
      return fromQuestion(step);
    case "loading":
      return fromLoading(step);
    case "leadForm":
      return fromLeadForm(step);
    case "offerTimer":
      return fromOfferTimer(step);
    case "info":
      return fromInfo(step);
    case "socialProof":
      return fromSocialProof(step);
    case "result":
      return fromResult(step);
    case "vsl":
      return fromVsl(step);
    default:
      return undefined;
  }
}

export const canConvert = (step: Step) => step.type !== "blocks" && convertToBlocks(step) !== undefined;
