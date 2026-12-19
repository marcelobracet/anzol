"use client";

import { Check, Clock, Droplet, Heart, Leaf, Shield, Smile, Sparkles, Star, Sun, type LucideIcon } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { goToCheckout } from "@/features/checkout/go-to-checkout";
import { MediaView } from "@/features/media/components/media-view";
import { VoiceNoteView } from "@/features/media/voice-note/voice-note-view";
import { QuizButton, StickyCta } from "@/features/runtime/components/quiz-button";
import { InlineText, RichText } from "@/features/runtime/components/rich-text";
import { FONT_VARS } from "@/features/runtime/fonts";
import { canAdvance } from "@/features/runtime/engine";
import { t } from "@/features/runtime/i18n";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { interactiveOf, optionsOf, timerOf, titleOf } from "../interactive";
import { OptionsBlockView } from "./options-block-view";
import { PercentagesView, reducedMotionNow } from "./percentages-view";
import { LoadingBlockView } from "./loading-block-view";
import { TimerBlockView } from "./timer-block-view";
import { ResultBlockView } from "./result-block-view";
import { TestimonialsView } from "./testimonials-view";
import { VideoBlockView } from "./video-block-view";
import type { RuntimeContext } from "../step-view-props";

// Formulário em arquivo separado, como a etapa de hoje: a validação de telefone pesa e só ele usa.
const LeadFormBlockView = lazy(() => import("./lead-form-block-view"));
import type { StepViewProps } from "../step-view-props";
import { pickCard } from "./pick-card";
import { isVisible, matchesAnswer, maxDelay, showsAutoButton, withColumns } from "./rules";
import { IDLE_FLOW, StepFlowContext, useStepFlow, type StepFlow } from "./step-flow";
import { INTERACTIVE_BLOCK_TYPES, type Block, type BlockIcon, type BlocksStep } from "./schema";
import {
  animationClass,
  blockBoxCss,
  blockStyleCss,
  resolveStyle,
  type BlockStyle,
  type BlockStyles,
  DEFAULT_FIXED_WIDTH,
  fixedPlacementCss,
  hasImageStyle,
  imageBoxCss,
  marginCss,
  imageCropVars,
  imageEffectsCss,
  imageFigureCss,
  hasEffects,
  type ImageEffects,
  isFixed,
  pickVariant,
  type FixedPosition,
} from "./style";

export const ICONS: Record<BlockIcon, LucideIcon> = {
  sparkles: Sparkles,
  heart: Heart,
  sun: Sun,
  droplet: Droplet,
  leaf: Leaf,
  smile: Smile,
  check: Check,
  star: Star,
  clock: Clock,
  shield: Shield,
};

// Junta classes sem deixar espaço sobrando: sem estilo, o HTML sai igual ao de antes.
const cx = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");

// Estilo resolvido (tipo + bloco) em CSS. Sem estilo nenhum devolve `undefined`: o bloco desenha igual a antes.
const boxed = (style: BlockStyle | undefined, themeBackground?: string): { style?: CSSProperties; className: string } => ({
  style: blockStyleCss(style, themeBackground),
  className: animationClass(style),
});

function Card({ icon, title, body, ctx, look }: { icon: BlockIcon; title: string; body?: string; ctx: InterpolationContext; look?: BlockStyle }) {
  const Icon = ICONS[icon];
  const { style, className } = boxed(look, "var(--q-surface)");
  return (
    <div className={cx("flex gap-3 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4", className)} style={style}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--q-primary)]/12 text-[var(--q-primary)]">
        <Icon className="size-[18px]" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">{interpolate(title, ctx)}</p>
        {body && <RichText text={body} ctx={ctx} className="mt-1 text-sm leading-relaxed opacity-80" />}
      </div>
    </div>
  );
}

function optionOrder(block: Extract<Block, { type: "answerCard" }>, ctx: InterpolationContext): string[] {
  const step = ctx.steps.find((s) => s.id === block.questionId);
  const question = step && optionsOf(step);
  return question ? question.options.map((o) => o.id) : [];
}

type MediaBlock = Extract<Block, { type: "media" }>;
type AnyMedia = NonNullable<MediaBlock["media"]>;
type ButtonBlock = Extract<Block, { type: "button" }>;

export const mediaWidth = (media: AnyMedia | undefined): number | undefined => (media && "displayWidth" in media ? media.displayWidth : undefined);
export const isFixedBlock = (block: Block): block is MediaBlock & { position: FixedPosition } => block.type === "media" && isFixed(block.position);
// Bloco preso embaixo (botão de hoje). Só o estilo de posição diz isso.
export const isFooterBlock = (block: Block, blockStyles?: BlockStyles) => placementOf(block, blockStyles) === "rodape";

// Onde o bloco fica na etapa: na ordem, antes dos outros, empurrado para o fim ou preso embaixo.
// Imagem e espaço seguem a ordem (a imagem tem a posição fixa dela).
export type Placement = "fluxo" | "inicio" | "fim" | "rodape";
export function placementOf(block: Block, blockStyles?: BlockStyles): Placement {
  if (block.type === "media" || block.type === "spacer") return "fluxo";
  const mode = resolveStyle(blockStyles, block)?.position?.mode;
  return mode === "rodape" || mode === "inicio" || mode === "fim" ? mode : "fluxo";
}

// Imagem do bloco já resolvida pela resposta (variação) ou a padrão.
export const pickMedia = (block: MediaBlock, ctx: InterpolationContext) => pickVariant(block.variants, ctx.answers)?.media ?? block.media;

function MediaBlockView({ block, ctx, cloudName, priority, fixed, look }: { block: MediaBlock; ctx: InterpolationContext; cloudName?: string; priority?: boolean; fixed: boolean; look?: BlockStyle }) {
  const media = pickMedia(block, ctx);
  if (!media && block.externalImage) return <ExternalImage image={block.externalImage} caption={block.caption} ctx={ctx} look={look} effects={block.effects} />;
  if (!media) return null;
  // Na mídia, o texto do estilo vale para a legenda; a caixa (fundo, espaço, sombra) para o bloco.
  const caption = block.caption && (
    <figcaption className="mt-2 text-sm opacity-70" style={blockStyleCss(look ? { ...look, background: undefined, padding: undefined, shadow: undefined, width: undefined, minHeight: undefined } : undefined)}>
      {interpolate(block.caption, ctx)}
    </figcaption>
  );
  const box = look ? blockBoxCss({ background: look.background, padding: look.padding, shadow: look.shadow }) : undefined;
  const anim = animationClass(look);
  // Sem estilo novo: caminho antigo, idêntico ao de antes.
  if (!fixed && !hasImageStyle(block)) {
    return (
      <figure className={anim || undefined} style={box}>
        <MediaView media={media} cloudName={cloudName} priority={priority} />
        {caption}
      </figure>
    );
  }
  const widthPct = mediaWidth(media) ?? 100;
  const boxedImage = block.aspect && block.aspect !== "original";
  const zoomed = (block.crop?.zoom ?? 1) !== 1;
  const fx = imageEffectsCss(block.effects);
  return (
    <figure className={anim || undefined} style={{ ...imageFigureCss(block, widthPct, fixed), ...box }}>
      <div className={block.effects?.tint ? "relative overflow-hidden" : "overflow-hidden"} style={{ ...imageBoxCss(block), ...fx.box }}>
        <div
          style={{ ...imageCropVars(block.crop), ...fx.media }}
          className={`[&_img]:rounded-[inherit] [&_video]:rounded-[inherit] ${
            boxedImage || block.crop ? "[&_img]:h-full [&_img]:object-cover [&_img]:[object-position:var(--op)] [&_video]:h-full [&_video]:object-cover [&_video]:[object-position:var(--op)]" : ""
          } ${boxedImage ? "h-full" : ""} ${zoomed ? "[&_img]:origin-[var(--op)] [&_img]:scale-[var(--zoom)] [&_video]:origin-[var(--op)] [&_video]:scale-[var(--zoom)]" : ""}`}
        >
          <MediaView media={"displayWidth" in media ? { ...media, displayWidth: undefined } : media} cloudName={cloudName} priority={priority} />
        </div>
        <Tint tint={block.effects?.tint} />
      </div>
      {caption}
    </figure>
  );
}

// Imagem só com URL (R2), como a de baixo do áudio na etapa Informação. Sem otimizador do Cloudinary.
// Cor por cima da imagem (escurecer para texto, puxar para a cor da marca).
function Tint({ tint }: { tint?: ImageEffects["tint"] }) {
  if (!tint) return null;
  return <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: tint.color, opacity: tint.opacity / 100 }} />;
}

function ExternalImage({ image, caption, ctx, look, effects }: { image: NonNullable<MediaBlock["externalImage"]>; caption?: string; ctx: InterpolationContext; look?: BlockStyle; effects?: ImageEffects }) {
  const box = look ? blockBoxCss({ background: look.background, padding: look.padding, shadow: look.shadow }) : undefined;
  const fx = imageEffectsCss(effects);
  // eslint-disable-next-line @next/next/no-img-element -- imagem do R2 (sem otimizador do Cloudinary)
  const img = <img src={image.url} alt={image.alt ?? ""} loading="lazy" className="w-full rounded-[var(--q-radius)] object-cover" style={fx.media} />;
  return (
    <figure className={animationClass(look) || undefined} style={box}>
      {hasEffects(effects) ? (
        <div className="relative overflow-hidden rounded-[var(--q-radius)]" style={fx.box}>
          {img}
          <Tint tint={effects?.tint} />
        </div>
      ) : (
        img
      )}
      {caption && <figcaption className="mt-2 text-sm opacity-70">{interpolate(caption, ctx)}</figcaption>}
    </figure>
  );
}

// Selo: a pílula que a Pergunta tem acima do título.
function BadgeView({ block, ctx, cloudName, look }: { block: Extract<Block, { type: "badge" }>; ctx: InterpolationContext; cloudName?: string; look?: BlockStyle }) {
  if (!block.text && !block.image) return null;
  const { style, className } = boxed(look);
  return (
    <span
      className={`mx-auto flex w-fit items-center gap-2 rounded-full border border-[var(--q-accent)]/40 bg-[var(--q-accent)]/10 px-4 py-1 text-xs font-bold tracking-[0.14em] text-[var(--q-accent)] uppercase ${className}`}
      style={style}
    >
      {block.image && (
        <span className="w-5 shrink-0">
          <MediaView media={block.image} cloudName={cloudName} sizes="20px" />
        </span>
      )}
      {block.text && interpolate(block.text, ctx)}
    </span>
  );
}

export type ButtonHandlers = { onPress?: (block: ButtonBlock) => void; disabled?: (block: ButtonBlock) => boolean; busy?: boolean };

function ButtonView({ block, ctx, look, locale, handlers }: { block: ButtonBlock; ctx: InterpolationContext; look?: BlockStyle; locale?: string; handlers?: ButtonHandlers }) {
  const sending = handlers?.busy && block.action.type === "advance";
  const label = sending ? t(locale ?? "pt", "sending") : block.label ? interpolate(block.label, ctx) : t(locale ?? "pt", "continue");
  const vars: Record<string, string> = {};
  const color = (c: string | undefined) => (c && c !== "tema" ? c : undefined);
  if (color(look?.background)) vars["--q-btn-bg"] = look!.background!;
  if (color(look?.pressedBackground)) vars["--q-btn-pressed"] = look!.pressedBackground!;
  if (color(look?.disabledBackground)) vars["--q-btn-disabled"] = look!.disabledBackground!;
  // O fundo fica nas variáveis acima (o "Ao tocar" e o "Desativado" dependem delas), não no style direto.
  const css = blockStyleCss(look ? { ...look, background: undefined } : undefined);
  const disabled = handlers?.disabled?.(block) ?? false;
  return (
    <QuizButton
      aria-busy={handlers?.busy || undefined}
      disabled={disabled}
      onClick={handlers?.onPress ? () => handlers.onPress!(block) : undefined}
      style={{ ...vars, ...css }}
      className={`bg-[var(--q-btn-bg,var(--q-primary))] active:bg-[var(--q-btn-pressed,var(--q-btn-bg,var(--q-primary)))] disabled:bg-[var(--q-btn-disabled,var(--q-btn-bg,var(--q-primary)))] ${animationClass(look)}`}
    >
      {label}
    </QuizButton>
  );
}

type BlockViewProps = {
  block: Block;
  stepId?: string; // etapa dona do bloco: a resposta das opções é dela
  dispatch?: StepViewProps["dispatch"];
  groupLabel?: string;
  loopPreview?: boolean; // prévia do Studio: animações repetem
  runtime?: RuntimeContext;
  isLast?: boolean;
  ctx: InterpolationContext;
  cloudName?: string;
  priority?: boolean;
  blockStyles?: BlockStyles;
  locale?: string;
  buttons?: ButtonHandlers;
};

// Margem fica numa caixa por fora do bloco: vale igual para todo tipo, e o bloco sem margem sai com o HTML de antes.
export function BlockView(props: BlockViewProps) {
  const look = resolveStyle(props.blockStyles, props.block);
  const margin = marginCss(look);
  const content = <BlockContent {...props} look={look} />;
  return margin ? (
    <div data-q-margin="" className="flow-root" style={margin}>
      {content}
    </div>
  ) : (
    content
  );
}

function BlockContent({ block, ctx, cloudName, priority, blockStyles, locale, buttons, stepId, dispatch, groupLabel, loopPreview, runtime, isLast, look }: BlockViewProps & { look: BlockStyle | undefined }) {
  switch (block.type) {
    case "title": {
      const { style, className } = boxed(look);
      return (
        <h1 className={cx("text-2xl leading-tight font-bold text-balance", className)} style={style}>
          <InlineText text={pickVariant(block.variants, ctx.answers)?.text ?? block.text} ctx={ctx} accent />
        </h1>
      );
    }
    case "text": {
      const { style, className } = boxed(look);
      return <RichText text={pickVariant(block.variants, ctx.answers)?.text ?? block.body} ctx={ctx} className={cx("text-base leading-relaxed opacity-90", className)} style={style} />;
    }
    case "card":
      return <Card icon={block.icon} title={block.title} body={block.body} ctx={ctx} look={look} />;
    case "answerCard": {
      const content = pickCard(block, ctx.answers, optionOrder(block, ctx));
      return <Card icon={block.icon} title={content.title} body={content.body} ctx={ctx} look={look} />;
    }
    case "quote": {
      const { style, className } = boxed(look, "var(--q-surface)");
      return (
        <figure className={cx("rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4", className)} style={style}>
          <p className="text-[var(--q-accent)]" aria-label="5 de 5 estrelas">★★★★★</p>
          <blockquote className="mt-2 text-base leading-relaxed">{interpolate(block.text, ctx)}</blockquote>
          {block.author && <figcaption className="mt-2 text-sm opacity-70">{interpolate(block.author, ctx)}</figcaption>}
        </figure>
      );
    }
    case "timeline": {
      const { style, className } = boxed(look, "var(--q-surface)");
      return (
        <ol className={cx("grid gap-3 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4", className)} style={style}>
          {block.items.map((item, i) => (
            <li key={i} className="flex items-center gap-3 text-sm">
              <span className="size-2.5 shrink-0 rounded-full bg-[var(--q-primary)]" aria-hidden />
              {interpolate(item, ctx)}
            </li>
          ))}
        </ol>
      );
    }
    case "voiceNote": {
      if (!block.voiceNote.audio) return null;
      const { style, className } = boxed(look);
      return style || className ? (
        <div className={className} style={style}>
          <VoiceNoteView note={block.voiceNote} />
        </div>
      ) : (
        <VoiceNoteView note={block.voiceNote} />
      );
    }
    case "media":
      return <MediaBlockView block={block} ctx={ctx} cloudName={cloudName} priority={priority} fixed={isFixedBlock(block)} look={look} />;
    case "badge":
      return <BadgeView block={block} ctx={ctx} cloudName={cloudName} look={look} />;
    case "button":
      return <ButtonView block={block} ctx={ctx} look={look} locale={locale} handlers={buttons} />;
    case "leadForm":
      return (
        <Suspense fallback={<div className="min-h-48" aria-busy />}>
          <LeadFormBlockView block={block} stepId={stepId ?? ""} ctx={ctx} dispatch={dispatch} runtime={runtime} isLast={isLast} look={look} />
        </Suspense>
      );
    case "loading":
      return <LoadingBlockView block={block} ctx={ctx} dispatch={dispatch} embedded={runtime?.embedded ?? true} isLast={isLast} look={look} />;
    case "timer":
      return <TimerBlockView block={block} ctx={ctx} offers={runtime?.offers} locale={locale} look={look} />;
    case "video":
      return <VideoBlockView block={block} stepId={stepId ?? ""} ctx={ctx} dispatch={dispatch} runtime={runtime} cloudName={cloudName} look={look} />;
    case "result":
      return <ResultBlockView block={block} ctx={ctx} cloudName={cloudName} priority={priority} look={look} />;
    case "testimonials":
      return <TestimonialsView block={block} ctx={ctx} cloudName={cloudName} look={look} />;
    case "spacer":
      return <div aria-hidden style={{ height: block.height }} />;
    case "divider": {
      const { style, className } = boxed(look);
      const color = look?.color;
      return (
        <hr
          className={cx("border-0", !color && "opacity-20", className)}
          style={{ ...style, borderTop: `${block.thickness}px ${block.line} ${color ?? "currentColor"}` }}
        />
      );
    }
    case "columns":
      return <ColumnsView block={block} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} locale={locale} look={look} loopPreview={loopPreview} />;
    case "percentages":
      return <PercentagesView block={block} ctx={ctx} look={look} loop={loopPreview} />;
    case "options":
      return <OptionsBlockView block={block} stepId={stepId ?? ""} ctx={ctx} dispatch={dispatch} cloudName={cloudName} look={look} label={groupLabel} />;
  }
}

const COLUMN_TEMPLATE: Record<Extract<Block, { type: "columns" }>["ratio"], string> = {
  "1:1": "minmax(0,1fr) minmax(0,1fr)",
  "1:2": "minmax(0,1fr) minmax(0,2fr)",
  "2:1": "minmax(0,2fr) minmax(0,1fr)",
};

// Colunas lado a lado, também no celular. `minmax(0, …)` impede a rolagem para o lado com conteúdo largo.
function ColumnsView({ block, ctx, cloudName, blockStyles, locale, look, loopPreview }: { block: Extract<Block, { type: "columns" }>; ctx: InterpolationContext; cloudName?: string; blockStyles?: BlockStyles; locale?: string; look?: BlockStyle; loopPreview?: boolean }) {
  const template = block.columns.length === 2 ? COLUMN_TEMPLATE[block.ratio] : `repeat(${block.columns.length},minmax(0,1fr))`;
  const { style, className } = boxed(look);
  return (
    <div className={cx("grid", className)} style={{ ...style, gridTemplateColumns: template, gap: block.gap }}>
      {block.columns.map((column, i) => (
        <div key={i} className="grid min-w-0 content-start gap-4">
          {column.map((inner) => {
            const view = <BlockView key={inner.id} block={inner} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} locale={locale} loopPreview={loopPreview} />;
            // Na prévia do Studio, cada bloco da coluna é um elemento que se escolhe com um clique.
            return loopPreview ? (
              <div key={inner.id} data-block-id={inner.id} className="min-w-0">
                {view}
              </div>
            ) : (
              view
            );
          })}
        </div>
      ))}
    </div>
  );
}

type CornerBadge = Extract<Block, { type: "badge" }> & { placement: Exclude<Extract<Block, { type: "badge" }>["placement"], "flow"> };
export const isCornerBadge = (block: Block): block is CornerBadge => block.type === "badge" && block.placement !== "flow";

const CORNER_CLASS: Record<CornerBadge["placement"], string> = {
  "top-left": "top-3 left-3",
  "top-right": "top-3 right-3",
  "bottom-left": "left-3",
  "bottom-right": "right-3",
};

// Selo nos cantos: preso à tela ao rolar, por cima do conteúdo e sem receber toque. Embaixo, sobe para não cobrir o botão preso.
function CornerBadges({ badges, ctx, cloudName, blockStyles, raised }: { badges: CornerBadge[]; ctx: InterpolationContext; cloudName?: string; blockStyles?: BlockStyles; raised: boolean }) {
  if (!badges.length) return null;
  const bottom = raised ? "calc(6.5rem + env(safe-area-inset-bottom))" : "calc(0.75rem + env(safe-area-inset-bottom))";
  return (
    <div className="pointer-events-none fixed inset-0 z-20">
      <div className="relative mx-auto h-full max-w-md">
        {badges.map((badge) => (
          <div key={badge.id} className={`absolute ${CORNER_CLASS[badge.placement]}`} style={badge.placement.startsWith("bottom") ? { bottom } : undefined}>
            <BlockView block={badge} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} />
          </div>
        ))}
      </div>
    </div>
  );
}

// Imagens fixas ficam por cima da etapa. Com "sticky", acompanham a rolagem (caixa da altura da tela que gruda no topo).
export function FixedLayer({ blocks, ctx, cloudName, blockStyles }: { blocks: (MediaBlock & { position: FixedPosition })[]; ctx: InterpolationContext; cloudName?: string; blockStyles?: BlockStyles }) {
  const placed = (block: MediaBlock & { position: FixedPosition }) => (
    <div key={block.id} className="pointer-events-auto" style={fixedPlacementCss(block.position, mediaWidth(pickMedia(block, ctx)) ?? DEFAULT_FIXED_WIDTH)}>
      <BlockView block={block} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} />
    </div>
  );
  const still = blocks.filter((b) => !b.position.sticky);
  const sticky = blocks.filter((b) => b.position.sticky);
  if (!blocks.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {still.map(placed)}
      {sticky.length > 0 && <div className="sticky top-0 h-dvh">{sticky.map(placed)}</div>}
    </div>
  );
}

// Quantos segundos a etapa está aberta, até o maior `delaySec` dos blocos. Revisitar mostra tudo na hora.
function useElapsed(limit: number, revisit: boolean): number {
  const [elapsed, setElapsed] = useState(revisit || limit === 0 ? Number.POSITIVE_INFINITY : 0);
  useEffect(() => {
    if (revisit || limit === 0) return;
    const start = Date.now();
    const timer = setInterval(() => {
      const seconds = (Date.now() - start) / 1000;
      setElapsed(seconds >= limit ? Number.POSITIVE_INFINITY : seconds);
      if (seconds >= limit) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [limit, revisit]);
  return elapsed;
}

export function BlocksView({ step, ctx, dispatch, cloudName, isFirst, isLast, runtime }: StepViewProps<BlocksStep>) {
  const { blockStyles, locale } = { blockStyles: runtime.blockStyles, locale: runtime.locale };
  const [revisit] = useState(() => runtime.seenSteps?.has(step.id) ?? false);
  useEffect(() => {
    runtime.seenSteps?.add(step.id);
  }, [runtime.seenSteps, step.id]);
  const elapsed = useElapsed(maxDelay(withColumns(step.blocks)), revisit);
  const [flow, register] = useState<StepFlow | null>(null);
  const [locks, setLocks] = useState<ReadonlySet<string>>(() => new Set(step.blocks.filter((b) => b.type === "percentages" && b.lockButton && !reducedMotionNow() && isVisible(b, ctx.answers, revisit ? Infinity : 0)).map((b) => b.id)));
  const lock = useCallback((id: string, on: boolean) => {
    setLocks((current) => {
      if (current.has(id) === on) return current;
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  const flowApi = useMemo(() => ({ flow: flow ?? IDLE_FLOW, register, lock }), [flow, lock]);

  // Dentro das colunas, cada bloco segue a própria regra.
  const prune = (b: Block): Block => (b.type === "columns" ? { ...b, columns: b.columns.map((c) => c.filter((x) => isVisible(x, ctx.answers, elapsed))) } : b);
  const visible = step.blocks.filter((b) => isVisible(b, ctx.answers, elapsed)).map(prune);
  const footer = visible.filter((b) => isFooterBlock(b, blockStyles) && !isCornerBadge(b));
  const corners = visible.filter(isCornerBadge);
  const inline = visible.filter((b) => !isFixedBlock(b) && !isFooterBlock(b, blockStyles) && !isCornerBadge(b));
  // "No começo" vem antes dos outros; "No fim" vai para um grupo empurrado para o fim da etapa.
  const ending = inline.filter((b) => placementOf(b, blockStyles) === "fim");
  const flowing = [...inline.filter((b) => placementOf(b, blockStyles) === "inicio"), ...inline.filter((b) => placementOf(b, blockStyles) === "fluxo")];
  // O contador, na última etapa, leva ao checkout da oferta dele; o formulário envia mesmo no fim.
  const kind = interactiveOf(step)?.kind;
  const timerOffer = kind === "timer" ? runtime.offers.find((o) => o.id === timerOf(step)?.offerId) : undefined;
  const lastButton = (kind === "timer" && Boolean(timerOffer)) || kind === "leadForm";
  const autoButton = (!isLast || lastButton) && showsAutoButton(step.blocks, ctx.answers);
  // Interativo ainda escondido pelo tempo não libera o avanço.
  const interactive = step.blocks.find((b) => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type));
  const waiting = interactive !== undefined && !visible.some((b) => b.id === interactive.id);
  const registered = flow ?? IDLE_FLOW;
  // A regra de avanço da engine vale já no HTML do servidor; o interativo acrescenta o que só ele sabe (ex.: data).
  const current = waiting ? { ready: false, busy: false } : { ...registered, ready: registered.ready && canAdvance(step, ctx.answers) && locks.size === 0 };

  const advance = () => {
    if (current.busy || !current.ready) return;
    if (isLast && timerOffer) {
      void runtime.track("checkout_click", step.id);
      return goToCheckout(timerOffer, runtime.embedded);
    }
    if (current.submit) current.submit();
    else dispatch({ type: "next" });
  };
  const buttons: ButtonHandlers = {
    busy: current.busy,
    disabled: (b) => b.action.type === "advance" && (!current.ready || current.busy),
    onPress: (b) => {
      if (b.action.type === "advance") return advance();
      const offerId = b.action.offerId;
      const offer = runtime.offers.find((o) => o.id === offerId);
      if (!offer) return;
      void runtime.track("checkout_click", step.id);
      goToCheckout(offer, runtime.embedded);
    },
  };
  const autoLabel = current.busy && kind === "leadForm" ? t(locale, "sending") : step.ctaLabel ? interpolate(step.ctaLabel, ctx) : t(locale, "continue");
  const autoCta = (
    <QuizButton disabled={!current.ready || current.busy} aria-busy={current.busy || undefined} onClick={advance}>
      {autoLabel}
    </QuizButton>
  );
  // Na última etapa, o botão que avança não aparece (como o de hoje); o de checkout aparece.
  // Com Carregamento, o botão que avança não aparece: a etapa segue sozinha.
  const shown = (b: Block) => !(b.type === "button" && b.action.type === "advance" && ((isLast && !lastButton) || kind === "loading"));

  const renderInline = (block: Block, priority: boolean) => (
    <BlockView
      key={block.id}
      block={block}
      ctx={ctx}
      cloudName={cloudName}
      priority={priority}
      blockStyles={blockStyles}
      locale={locale}
      buttons={buttons}
      stepId={step.id}
      dispatch={dispatch}
      groupLabel={titleOf(step) ?? step.name}
      runtime={runtime}
      isLast={isLast}
    />
  );

  return (
    <StepFlowContext.Provider value={flowApi}>
      <div className={cx("relative grid gap-4", step.verticalAlign === "center" && "my-auto content-center", step.verticalAlign === "bottom" && "mt-auto content-end")} style={step.gap === undefined ? FONT_VARS : { ...FONT_VARS, gap: step.gap }}>
        {flowing.filter(shown).map((block, i) => renderInline(block, isFirst && i < 2))}
        <FixedLayer blocks={visible.filter(isFixedBlock)} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} />
      </div>
      {ending.some(shown) && (
        <div className="mt-auto grid pt-4" style={{ gap: step.gap ?? 16 }}>
          {ending.filter(shown).map((block) => renderInline(block, false))}
        </div>
      )}
      <CornerBadges badges={corners} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} raised={footer.some(shown) || autoButton} />
      {footer.some(shown) ? (
        <div
          // Com grupo "No fim", ele já ocupa o espaço livre: o rodapé só gruda embaixo.
          className={`sticky bottom-0 -mx-4 ${ending.some(shown) ? "" : "mt-auto "}grid gap-2 bg-gradient-to-t from-[var(--q-bg)] via-[var(--q-bg)] to-transparent px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]`}
        >
          {footer.filter(shown).map((block) => (
            <BlockView key={block.id} block={block} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} locale={locale} buttons={buttons} />
          ))}
          {autoButton && autoCta}
        </div>
      ) : (
        autoButton && (
          // Sem bloco no rodapé: o mesmo botão preso de antes.
          <StickyCta pushed={ending.some(shown)} disabled={!current.ready || current.busy} aria-busy={current.busy || undefined} onClick={advance}>
            {autoLabel}
          </StickyCta>
        )
      )}
    </StepFlowContext.Provider>
  );
}

export { useStepFlow, matchesAnswer };
