import { MediaView } from "@/features/media/components/media-view";
import { VoiceNoteView } from "@/features/media/voice-note/voice-note-view";
import { RichText } from "@/features/runtime/components/rich-text";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { pickResult } from "../result/pick-result";
import type { Block } from "./schema";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type ResultBlock = Extract<Block, { type: "result" }>;

// Mídia, título, áudio e texto da variante que casar com as respostas, como a etapa Resultado.
export function ResultBlockView({ block, ctx, cloudName, priority, look }: { block: ResultBlock; ctx: InterpolationContext; cloudName?: string; priority?: boolean; look?: BlockStyle }) {
  const content = pickResult(block, ctx.steps, ctx.answers);
  return (
    <div className={animationClass(look) || undefined} style={blockStyleCss(look)}>
      {content.media && <MediaView media={content.media} cloudName={cloudName} priority={priority} />}
      <h1 className={`${content.media ? "mt-6 " : ""}text-3xl leading-tight font-bold text-balance`}>{interpolate(content.title, ctx)}</h1>
      {block.voiceNote && <VoiceNoteView note={block.voiceNote} />}
      {content.body && <RichText text={content.body} ctx={ctx} className="mt-3 text-base leading-relaxed opacity-90" />}
    </div>
  );
}
