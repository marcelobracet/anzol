"use client";

import { useState, type DragEvent } from "react";
import type { Theme } from "@/features/quiz/document/schema";
import { MediaView } from "@/features/media/components/media-view";
import { QuizButton } from "@/features/runtime/components/quiz-button";
import { BlockView } from "@/features/steps/blocks/blocks-view";
import { DRAG_MOVE, DRAG_NEW, insertBlock, moveBlockTo } from "@/features/steps/blocks/ops";
import type { BlocksStep, BlockType } from "@/features/steps/blocks/schema";
import { newBlock } from "@/features/steps/blocks/templates";
import type { Step } from "@/features/steps/schema";

type Props = {
  step: BlocksStep;
  steps: Step[];
  cloudName?: string;
  activeBlockId: string | null;
  onActiveBlock: (id: string | null) => void;
  onChange: (step: BlocksStep) => void;
  // Cabeçalho igual ao do player (voltar, logo e progresso), só para mostrar: não navega.
  chrome?: { logo?: Theme["logo"]; showProgress: boolean; progress: number; canGoBack: boolean };
};

const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_NEW) || e.dataTransfer.types.includes(DRAG_MOVE);

// Montagem da etapa de blocos direto na prévia: solta blocos da biblioteca nos vãos e arrasta para reordenar.
export function BlocksCanvas({ step, steps, cloudName, activeBlockId, onActiveBlock, onChange, chrome }: Props) {
  const [over, setOver] = useState<number | null>(null);
  const blocks = step.blocks;
  const ctx = { steps, answers: {} };

  const drop = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const type = e.dataTransfer.getData(DRAG_NEW) as BlockType;
    const moveId = e.dataTransfer.getData(DRAG_MOVE);
    if (type) {
      const block = newBlock(type);
      onChange({ ...step, blocks: insertBlock(blocks, index, block) });
      onActiveBlock(block.id);
    } else if (moveId) {
      onChange({ ...step, blocks: moveBlockTo(blocks, moveId, index) });
    }
  };
  const zone = (index: number, last = false) => (
    <div
      key={`zone-${index}`}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        if (over !== index) setOver(index);
      }}
      onDragLeave={() => setOver((o) => (o === index ? null : o))}
      onDrop={drop(index)}
      className={`flex items-center justify-center rounded-md text-[11px] font-semibold transition-all ${
        over === index ? "h-8 bg-[var(--q-primary)] text-[var(--q-on-primary)]" : last ? "min-h-6 flex-1" : "h-3"
      }`}
    >
      {over === index && "Soltar aqui"}
    </div>
  );

  return (
    <div className="flex min-h-full flex-col px-4 pb-4" onDragEnd={() => setOver(null)}>
      {chrome && (
        <div aria-hidden className="pointer-events-none">
          <div className="flex h-14 items-center gap-3">
            <span className={`-ml-2 grid size-10 place-items-center text-xl ${chrome.canGoBack ? "" : "invisible"}`}>←</span>
            <div className="flex flex-1 justify-center">
              {chrome.logo && (
                <div className="w-24">
                  <MediaView media={chrome.logo} cloudName={cloudName} sizes="96px" />
                </div>
              )}
            </div>
            <span className="size-10" />
          </div>
          {chrome.showProgress && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--q-surface)]">
              <div className="h-full rounded-full bg-[var(--q-primary)]" style={{ width: `${Math.round(chrome.progress * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      <div className="pt-6" />
      {blocks.length === 0 && (
        <p className="rounded-[var(--q-radius)] border border-dashed border-current/30 p-4 text-center text-sm opacity-70">
          Arraste blocos do painel para cá
        </p>
      )}
      {blocks.map((block, i) => {
        const active = block.id === activeBlockId;
        return [
          zone(i),
          <div
            key={block.id}
            role="button"
            tabIndex={0}
            draggable
            aria-pressed={active}
            aria-label="Bloco: clique para editar, arraste para mover"
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_MOVE, block.id);
              e.dataTransfer.effectAllowed = "move";
            }}
            onClick={() => onActiveBlock(block.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onActiveBlock(block.id);
              }
            }}
            className={`cursor-grab rounded-[calc(var(--q-radius)+4px)] outline-2 outline-offset-4 active:cursor-grabbing ${
              active ? "outline outline-[#2d5bff]" : "hover:outline hover:outline-[#2d5bff]/40"
            }`}
          >
            <div className="pointer-events-none">
              {block.type === "media" && !block.media ? (
                <div className="flex h-32 items-center justify-center rounded-[var(--q-radius)] border border-dashed border-current/30 text-sm opacity-70">
                  Imagem: escolha no painel
                </div>
              ) : block.type === "voiceNote" && !block.voiceNote.audio ? (
                <div className="flex h-16 items-center justify-center rounded-[var(--q-radius)] border border-dashed border-current/30 text-sm opacity-70">
                  Áudio do WhatsApp: envie o áudio no painel
                </div>
              ) : (
                <BlockView block={block} ctx={ctx} cloudName={cloudName} />
              )}
            </div>
          </div>,
        ];
      })}
      {zone(blocks.length, true)}
      <QuizButton tabIndex={-1} className="pointer-events-none mt-2">{step.ctaLabel}</QuizButton>
    </div>
  );
}
