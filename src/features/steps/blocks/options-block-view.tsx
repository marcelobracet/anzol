"use client";

import { useCallback, useEffect, useState, type CSSProperties, type Dispatch } from "react";
import { MediaView } from "@/features/media/components/media-view";
import { canAdvance, type QuizAction } from "@/features/runtime/engine";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { DateSelects } from "../question/date-selects";
import { optionColors } from "../question/question-view";
import type { Block } from "./schema";
import { useStepFlow } from "./step-flow";
import { animationClass, blockBoxCss, legacySpace, textStyleCss, type BlockStyle } from "./style";

type OptionsBlock = Extract<Block, { type: "options" }>;

type Props = {
  block: OptionsBlock;
  stepId: string;
  ctx: InterpolationContext;
  dispatch?: Dispatch<QuizAction>;
  cloudName?: string;
  look?: BlockStyle;
  label?: string; // nome do grupo para o leitor de tela (título da etapa)
};

// Estilo vale para cada opção: fundo, cantos, borda, sombra e texto. "Ao tocar" pinta a marcada.
function optionCss(look: BlockStyle | undefined, selected: boolean): CSSProperties | undefined {
  if (!look) return undefined;
  const background = selected && look.pressedBackground && look.pressedBackground !== "tema" ? look.pressedBackground : look.background;
  const box = blockBoxCss({ ...look, background, width: undefined, alignSelf: undefined, position: undefined });
  const text = textStyleCss({ ...look, spaceAbove: undefined, spaceBelow: undefined });
  return box || text ? { ...box, ...text } : undefined;
}

// As opções da Pergunta, num bloco. A resposta continua sendo da etapa (stepId), como hoje.
export function OptionsBlockView({ block, stepId, ctx, dispatch, cloudName, look, label }: Props) {
  const chosen = ctx.answers[stepId] ?? [];
  const multi = block.selection.mode === "multi";
  const filled = block.optionStyle === "filled";
  const { register } = useStepFlow();
  const [dateReady, setDateReady] = useState(false);
  const isDate = block.layout === "date" && Boolean(block.date);
  // O bloco não tem o texto do botão; para a regra de avanço, o rótulo não importa.
  const core = { ...block, selection: block.selection.mode === "multi" ? { ...block.selection, ctaLabel: "" } : block.selection };
  const ready = isDate ? dateReady : canAdvance({ ...core, id: stepId, type: "question", name: "", hidden: false, title: "" }, ctx.answers);
  useEffect(() => {
    register({ ready, busy: false });
    return () => register(null);
  }, [ready, register]);
  const onDateReady = useCallback((r: boolean) => setDateReady(r), []);
  const select = (optionId: string) => dispatch?.({ type: "select", stepId, optionId });
  const legacy = legacySpace(look);
  const spacing = legacy.top || legacy.bottom ? { marginTop: legacy.top, marginBottom: legacy.bottom } : undefined;

  return (
    <div className={animationClass(look) || undefined} style={spacing}>
      {block.prompt && <p className="text-center text-lg font-bold">{interpolate(block.prompt, ctx)}</p>}
      {isDate && block.date ? (
        <DateSelects step={{ id: stepId, options: block.options }} date={block.date} chosen={chosen[0]} ctx={ctx} dispatch={dispatch ?? (() => {})} onReady={onDateReady} />
      ) : (
        <div role={multi ? "group" : "radiogroup"} aria-label={label} className={`grid gap-3 ${block.prompt ? "mt-3" : ""} ${block.layout === "grid" ? "grid-cols-2" : "grid-cols-1"}`}>
          {block.options.map((option) => {
            const selected = chosen.includes(option.id);
            return (
              <button
                key={option.id}
                type="button"
                role={multi ? "checkbox" : "radio"}
                aria-checked={selected}
                onClick={() => select(option.id)}
                style={optionCss(look, selected)}
                className={`flex min-h-14 items-center gap-3 rounded-[var(--q-radius)] border-2 px-4 py-3 text-left text-base font-medium transition active:scale-[0.98] ${
                  block.layout === "grid" ? "flex-col justify-center text-center" : ""
                } ${optionColors(filled, selected)}`}
              >
                {option.image && <MediaView media={option.image} cloudName={cloudName} sizes="50vw" />}
                {option.emoji && (
                  <span aria-hidden className={filled ? "text-4xl" : "text-2xl"}>
                    {option.emoji}
                  </span>
                )}
                <span className={filled ? "text-lg font-extrabold uppercase" : ""}>{interpolate(option.label, ctx)}</span>
              </button>
            );
          })}
        </div>
      )}
      {block.footnote && <p className="mt-4 text-center text-sm opacity-70">{interpolate(block.footnote, ctx)}</p>}
    </div>
  );
}
