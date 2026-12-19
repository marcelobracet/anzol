"use client";

import type { Dispatch } from "react";
import type { QuizAction } from "@/features/runtime/engine";
import type { InterpolationContext } from "@/features/runtime/interpolate";
import { videoCore } from "../interactive";
import type { RuntimeContext } from "../step-view-props";
import type { VslStep } from "../vsl/schema";
import { VideoPlaceholder, VslView } from "../vsl/vsl-view";
import type { Block } from "./schema";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type VideoBlock = Extract<Block, { type: "video" }>;

// O bloco é o mesmo player da etapa VSL, sem headline (vira bloco Título). O tempo assistido é da etapa (stepId).
export const videoAsStep = (block: VideoBlock, stepId: string): VslStep => ({ ...videoCore(block), video: block.video, id: stepId, type: "vsl", name: "", hidden: false });

type Props = { block: VideoBlock; stepId: string; ctx: InterpolationContext; dispatch?: Dispatch<QuizAction>; runtime?: RuntimeContext; cloudName?: string; look?: BlockStyle };

export function VideoBlockView({ block, stepId, ctx, dispatch, runtime, cloudName, look }: Props) {
  // No quadro do Studio não há player: só o espaço do vídeo, no formato escolhido.
  if (!runtime) return <VideoPlaceholder vertical={block.aspect === "9:16"} label="Vídeo" hint="O player aparece na prévia." />;
  const view = <VslView step={videoAsStep(block, stepId)} ctx={ctx} dispatch={dispatch ?? (() => {})} runtime={runtime} cloudName={cloudName} isFirst={false} isLast={false} />;
  const style = blockStyleCss(look);
  const className = animationClass(look);
  return style || className ? (
    <div className={className} style={style}>
      {view}
    </div>
  ) : (
    view
  );
}
