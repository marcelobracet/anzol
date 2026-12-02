import { Check, Clock, Droplet, Heart, Leaf, Shield, Smile, Sparkles, Star, Sun, type LucideIcon } from "lucide-react";
import { MediaView } from "@/features/media/components/media-view";
import { VoiceNoteView } from "@/features/media/voice-note/voice-note-view";
import { StickyCta } from "@/features/runtime/components/quiz-button";
import { RichText } from "@/features/runtime/components/rich-text";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import type { StepViewProps } from "../step-view-props";
import { pickCard } from "./pick-card";
import type { Block, BlockIcon, BlocksStep } from "./schema";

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

export function BlockView({ block, ctx, cloudName, priority }: { block: Block; ctx: InterpolationContext; cloudName?: string; priority?: boolean }) {
  switch (block.type) {
    case "title":
      return <h1 className="text-2xl leading-tight font-bold text-balance">{interpolate(block.text, ctx)}</h1>;
    case "text":
      return <RichText text={block.body} ctx={ctx} className="text-base leading-relaxed opacity-90" />;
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
      if (!block.media) return null;
      return (
        <figure>
          <MediaView media={block.media} cloudName={cloudName} priority={priority} />
          {block.caption && <figcaption className="mt-2 text-sm opacity-70">{interpolate(block.caption, ctx)}</figcaption>}
        </figure>
      );
  }
}

export function BlocksView({ step, ctx, dispatch, cloudName, isFirst, isLast }: StepViewProps<BlocksStep>) {
  return (
    <>
      <div className="grid gap-4">
        {step.blocks.map((block, i) => (
          <BlockView key={block.id} block={block} ctx={ctx} cloudName={cloudName} priority={isFirst && i < 2} />
        ))}
      </div>
      {!isLast && <StickyCta onClick={() => dispatch({ type: "next" })}>{interpolate(step.ctaLabel, ctx)}</StickyCta>}
    </>
  );
}
