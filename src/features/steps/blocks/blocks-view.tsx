import { Check, Clock, Droplet, Heart, Leaf, Shield, Smile, Sparkles, Star, Sun, type LucideIcon } from "lucide-react";
import { MediaView } from "@/features/media/components/media-view";
import { VoiceNoteView } from "@/features/media/voice-note/voice-note-view";
import { StickyCta } from "@/features/runtime/components/quiz-button";
import { InlineText, RichText } from "@/features/runtime/components/rich-text";
import { FONT_VARS } from "@/features/runtime/fonts";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import type { StepViewProps } from "../step-view-props";
import { pickCard } from "./pick-card";
import type { Block, BlockIcon, BlocksStep } from "./schema";
import {
  DEFAULT_FIXED_WIDTH,
  fixedPlacementCss,
  hasImageStyle,
  imageBoxCss,
  imageCropVars,
  imageFigureCss,
  isFixed,
  pickVariant,
  textStyleCss,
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

function Card({ icon, title, body, ctx }: { icon: BlockIcon; title: string; body?: string; ctx: InterpolationContext }) {
  const Icon = ICONS[icon];
  return (
    <div className="flex gap-3 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4">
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
  const question = ctx.steps.find((s) => s.id === block.questionId);
  return question?.type === "question" ? question.options.map((o) => o.id) : [];
}

type MediaBlock = Extract<Block, { type: "media" }>;
type AnyMedia = NonNullable<MediaBlock["media"]>;

export const mediaWidth = (media: AnyMedia | undefined): number | undefined => (media && "displayWidth" in media ? media.displayWidth : undefined);
export const isFixedBlock = (block: Block): block is MediaBlock & { position: FixedPosition } => block.type === "media" && isFixed(block.position);

// Imagem do bloco já resolvida pela resposta (variação) ou a padrão.
export const pickMedia = (block: MediaBlock, ctx: InterpolationContext) => pickVariant(block.variants, ctx.answers)?.media ?? block.media;

function MediaBlockView({ block, ctx, cloudName, priority, fixed }: { block: MediaBlock; ctx: InterpolationContext; cloudName?: string; priority?: boolean; fixed: boolean }) {
  const media = pickMedia(block, ctx);
  if (!media) return null;
  const caption = block.caption && <figcaption className="mt-2 text-sm opacity-70">{interpolate(block.caption, ctx)}</figcaption>;
  // Sem estilo novo: caminho antigo, idêntico ao de antes.
  if (!fixed && !hasImageStyle(block)) {
    return (
      <figure>
        <MediaView media={media} cloudName={cloudName} priority={priority} />
        {caption}
      </figure>
    );
  }
  const widthPct = mediaWidth(media) ?? 100;
  const boxed = block.aspect && block.aspect !== "original";
  const zoomed = (block.crop?.zoom ?? 1) !== 1;
  return (
    <figure style={imageFigureCss(block, widthPct, fixed)}>
      <div className="overflow-hidden" style={imageBoxCss(block)}>
        <div
          style={imageCropVars(block.crop)}
          className={`[&_img]:rounded-[inherit] [&_video]:rounded-[inherit] ${
            boxed || block.crop ? "[&_img]:h-full [&_img]:object-cover [&_img]:[object-position:var(--op)] [&_video]:h-full [&_video]:object-cover [&_video]:[object-position:var(--op)]" : ""
          } ${boxed ? "h-full" : ""} ${zoomed ? "[&_img]:origin-[var(--op)] [&_img]:scale-[var(--zoom)] [&_video]:origin-[var(--op)] [&_video]:scale-[var(--zoom)]" : ""}`}
        >
          <MediaView media={"displayWidth" in media ? { ...media, displayWidth: undefined } : media} cloudName={cloudName} priority={priority} />
        </div>
      </div>
      {caption}
    </figure>
  );
}

export function BlockView({ block, ctx, cloudName, priority }: { block: Block; ctx: InterpolationContext; cloudName?: string; priority?: boolean }) {
  switch (block.type) {
    case "title":
      return (
        <h1 className="text-2xl leading-tight font-bold text-balance" style={textStyleCss(block.style)}>
          <InlineText text={pickVariant(block.variants, ctx.answers)?.text ?? block.text} ctx={ctx} accent />
        </h1>
      );
    case "text":
      return <RichText text={pickVariant(block.variants, ctx.answers)?.text ?? block.body} ctx={ctx} className="text-base leading-relaxed opacity-90" style={textStyleCss(block.style)} />;
    case "card":
      return <Card icon={block.icon} title={block.title} body={block.body} ctx={ctx} />;
    case "answerCard": {
      const content = pickCard(block, ctx.answers, optionOrder(block, ctx));
      return <Card icon={block.icon} title={content.title} body={content.body} ctx={ctx} />;
    }
    case "quote":
      return (
        <figure className="rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4">
          <p className="text-[var(--q-accent)]" aria-label="5 de 5 estrelas">★★★★★</p>
          <blockquote className="mt-2 text-base leading-relaxed">{interpolate(block.text, ctx)}</blockquote>
          {block.author && <figcaption className="mt-2 text-sm opacity-70">{interpolate(block.author, ctx)}</figcaption>}
        </figure>
      );
    case "timeline":
      return (
        <ol className="grid gap-3 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4">
          {block.items.map((item, i) => (
            <li key={i} className="flex items-center gap-3 text-sm">
              <span className="size-2.5 shrink-0 rounded-full bg-[var(--q-primary)]" aria-hidden />
              {interpolate(item, ctx)}
            </li>
          ))}
        </ol>
      );
    case "voiceNote":
      return block.voiceNote.audio ? <VoiceNoteView note={block.voiceNote} /> : null;
    case "media":
      return <MediaBlockView block={block} ctx={ctx} cloudName={cloudName} priority={priority} fixed={isFixedBlock(block)} />;
  }
}

// Imagens fixas ficam por cima da etapa. Com "sticky", acompanham a rolagem (caixa da altura da tela que gruda no topo).
export function FixedLayer({ blocks, ctx, cloudName }: { blocks: (MediaBlock & { position: FixedPosition })[]; ctx: InterpolationContext; cloudName?: string }) {
  const placed = (block: MediaBlock & { position: FixedPosition }) => (
    <div key={block.id} className="pointer-events-auto" style={fixedPlacementCss(block.position, mediaWidth(pickMedia(block, ctx)) ?? DEFAULT_FIXED_WIDTH)}>
      <BlockView block={block} ctx={ctx} cloudName={cloudName} />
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

export function BlocksView({ step, ctx, dispatch, cloudName, isFirst, isLast }: StepViewProps<BlocksStep>) {
  return (
    <>
      <div className="relative grid gap-4" style={FONT_VARS}>
        {step.blocks.filter((b) => !isFixedBlock(b)).map((block, i) => (
          <BlockView key={block.id} block={block} ctx={ctx} cloudName={cloudName} priority={isFirst && i < 2} />
        ))}
        <FixedLayer blocks={step.blocks.filter(isFixedBlock)} ctx={ctx} cloudName={cloudName} />
      </div>
      {!isLast && <StickyCta onClick={() => dispatch({ type: "next" })}>{interpolate(step.ctaLabel, ctx)}</StickyCta>}
    </>
  );
}
