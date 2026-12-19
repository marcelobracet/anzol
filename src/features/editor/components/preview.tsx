"use client";

import { useState } from "react";
import type { QuizDocument } from "@/features/quiz/document/schema";
import { QuizPlayer } from "@/features/runtime/components/quiz-player";
import { playableSteps } from "@/features/runtime/engine";
import { fontClassName } from "@/features/runtime/fonts";
import { themeStyle } from "@/features/runtime/theme";
import type { BlocksStep } from "@/features/steps/blocks/schema";
import { useFitScale } from "../use-fit-scale";
import { BlocksCanvas } from "./blocks-canvas";

const FRAME = { width: 375, height: 740 };

type Props = {
  document: QuizDocument;
  selectedId: string | null;
  cloudName?: string;
  bunnyHost?: string;
  locale: string;
  resetKey: number;
  // Etapa de blocos: montar na prévia (arrastar e soltar). Sem isso a prévia só toca o quiz.
  blocks?: {
    activeBlockId: string | null;
    onActiveBlock: (id: string | null) => void;
    onChange: (step: BlocksStep) => void;
  };
};

// Mesmo player do runtime, numa moldura de celular. Trocar de step reinicia o preview nele.
export function Preview({
  document: doc,
  selectedId,
  cloudName,
  bunnyHost,
  locale,
  resetKey,
  blocks,
}: Props) {
  const { ref: areaRef, scale } = useFitScale<HTMLDivElement>(FRAME);
  const selected = doc.steps.find((s) => s.id === selectedId);
  const [mode, setMode] = useState<"build" | "play">("build");
  const building = blocks && selected?.type === "blocks" && mode === "build";
  // A posição entra na key: reordenar reinicia o preview no step selecionado.
  const position = doc.steps
    .filter((s) => !s.hidden)
    .findIndex((s) => s.id === selectedId);
  const playable = playableSteps(doc);
  const at = Math.max(
    0,
    playable.findIndex((s) => s.id === selectedId),
  );
  const chrome = {
    logo: doc.theme.logo,
    showProgress: doc.settings.showProgress,
    progress: playable.length <= 1 ? 1 : at / (playable.length - 1),
    canGoBack: doc.settings.allowBack && at > 0,
  };
  return (
    <div className="flex h-full min-h-0 w-full flex-col items-center gap-2">
      {blocks && selected?.type === "blocks" && (
        <div
          role="radiogroup"
          aria-label="Modo da prévia"
          className="flex rounded-lg border bg-background p-0.5 text-xs font-medium"
        >
          {(
            [
              ["build", "Montar"],
              ["play", "Testar como a pessoa"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={`rounded-md px-3 py-1.5 ${mode === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div
        ref={areaRef}
        className="flex min-h-0 w-full flex-1 items-start justify-center"
      >
        <div
          className="relative shrink-0"
          style={{ width: FRAME.width * scale, height: FRAME.height * scale }}
        >
          <div
            data-preview-scroll
            style={{
              ...themeStyle(doc.theme),
              width: FRAME.width,
              height: FRAME.height,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
            className={`${fontClassName(doc.theme.font)} absolute top-0 left-0 overflow-y-auto rounded-[2rem] border-[8px] border-zinc-900 sm:rounded-[2.5rem] sm:border-[10px] dark:border-zinc-700 bg-[var(--q-bg)] text-[var(--q-text)] shadow-xl`}
          >
            {building && selected?.type === "blocks" ? (
              <BlocksCanvas
                step={selected}
                steps={doc.steps}
                cloudName={cloudName}
                chrome={chrome}
                blockStyles={doc.theme.blockStyles}
                offerIds={doc.offers.map((o) => o.id)}
                isLast={playable.length > 0 && at === playable.length - 1 && playable[at]?.id === selectedId}
                locale={locale}
                {...blocks}
              />
            ) : (
              <QuizPlayer
                key={`${selectedId}-${position}-${resetKey}`}
                document={doc}
                cloudName={cloudName}
                bunnyHost={bunnyHost}
                locale={locale}
                initialStepId={selectedId ?? undefined}
                embedded
              />
            )}
          </div>
        </div>
      </div>
      {selected?.hidden && (
        <p className="text-xs text-warning">
          Este step está oculto e não aparece no quiz.
        </p>
      )}
    </div>
  );
}
