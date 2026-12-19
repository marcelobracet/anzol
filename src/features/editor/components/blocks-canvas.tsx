"use client";

import { useRef, useState, type DragEvent } from "react";
import type { Theme } from "@/features/quiz/document/schema";
import { MediaView } from "@/features/media/components/media-view";
import { QuizButton } from "@/features/runtime/components/quiz-button";
import { FONT_VARS } from "@/features/runtime/fonts";
import { BlockView, isFixedBlock, placementOf, type Placement } from "@/features/steps/blocks/blocks-view";
import { DRAG_MOVE, DRAG_NEW, insertBlock, moveBlockTo } from "@/features/steps/blocks/ops";
import { hasRules, showsAutoButton } from "@/features/steps/blocks/rules";
import type { BlockStyles } from "@/features/steps/blocks/style";
import { INTERACTIVE_BLOCK_TYPES, type Block, type BlocksStep, type BlockType } from "@/features/steps/blocks/schema";
import { needsOffer, newBlock, withOffer } from "@/features/steps/blocks/templates";
import { interactiveOf, optionsOf, timerOf } from "@/features/steps/interactive";
import type { Step } from "@/features/steps/schema";
import { FixedImage } from "./fixed-image";
import { SpacingOverlay } from "./spacing-overlay";

type Props = {
  step: BlocksStep;
  steps: Step[];
  cloudName?: string;
  activeBlockId: string | null;
  onActiveBlock: (id: string | null) => void;
  onChange: (step: BlocksStep) => void;
  // Cabeçalho igual ao do player (voltar, logo e progresso), só para mostrar: não navega.
  chrome?: { logo?: Theme["logo"]; showProgress: boolean; progress: number; canGoBack: boolean };
  blockStyles?: BlockStyles;
  locale?: string;
  offerIds?: string[]; // o Contador nasce na primeira oferta; sem oferta, não entra
  isLast?: boolean; // última etapa que a pessoa vê: o botão que avança não aparece (não há para onde ir)
};

const PLACE_LABELS: Record<Exclude<Placement, "fluxo">, string> = { inicio: "No começo", fim: "No fim", rodape: "Presa embaixo" };

// Igual ao grupo principal da página (blocks-view): centro divide o espaço livre em cima e embaixo; base empurra para baixo.
const ALIGN_CLASS: Record<NonNullable<BlocksStep["verticalAlign"]>, string> = { top: "", center: "my-auto", bottom: "mt-auto" };

const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_NEW) || e.dataTransfer.types.includes(DRAG_MOVE);

// Montagem da etapa de blocos direto na prévia: solta blocos da biblioteca nos vãos e arrasta para reordenar.
export function BlocksCanvas({ step, steps, cloudName, activeBlockId, onActiveBlock, onChange, chrome, blockStyles, locale, offerIds = [], isLast = false }: Props) {
  const [over, setOver] = useState<number | null>(null);
  const blocks = step.blocks;
  const areaRef = useRef<HTMLDivElement>(null);
  // "Simular resposta": escolhe o que a pessoa respondeu para ver a variação de cada bloco.
  const [sim, setSim] = useState<Record<string, string>>({});
  const answers = Object.fromEntries(Object.entries(sim).filter(([, optionId]) => optionId).map(([stepId, optionId]) => [stepId, [optionId]]));
  const ctx = { steps, answers };
  const uses = (stepId: string) =>
    blocks.some(
      (b) =>
        (b.type !== "result" && "variants" in b && b.variants?.some((v) => v.stepId === stepId)) ||
        (b.type === "answerCard" && b.questionId === stepId) ||
        (b.rules && "when" in b.rules && b.rules.when?.stepId === stepId),
    );
  const simulated = steps.flatMap((s) => {
    const q = optionsOf(s);
    return q && s.id !== step.id && uses(s.id) ? [{ id: s.id, name: s.name, options: q.options }] : [];
  });
  const updateBlock = (next: Block) => onChange({ ...step, blocks: blocks.map((b) => (b.id === next.id ? next : b)) });
  const gap = step.gap ?? 16;
  // As mesmas regras da página: na última etapa e com Carregamento, o botão que avança não aparece.
  const kind = interactiveOf(step)?.kind;
  const timerOffer = kind === "timer" && offerIds.includes(timerOf(step)?.offerId ?? "");
  const lastButton = timerOffer || kind === "leadForm";
  const advanceHidden = kind === "loading" ? "Com Carregamento a etapa avança sozinha" : isLast && !lastButton ? "Na última etapa não há para onde avançar" : undefined;
  const autoButton = (!isLast || lastButton) && showsAutoButton(blocks, answers);
  const ending = blocks.filter((b) => placementOf(b, blockStyles) === "fim");
  const footer = blocks.filter((b) => placementOf(b, blockStyles) === "rodape");
  // Clique numas colunas escolhe o bloco de dentro que está embaixo do ponteiro (o conteúdo não recebe clique).
  const pick = (block: Block, e: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    if (block.type !== "columns") return onActiveBlock(block.id);
    const inner = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-block-id]")].find((el) => {
      const r = el.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    onActiveBlock(inner?.dataset.blockId ?? block.id);
  };

  // Soltar em cima de um bloco também vale: metade de cima entra antes dele, metade de baixo depois.
  // Os vãos são finos demais quando o celular da prévia está reduzido.
  const indexAt = (e: DragEvent, i: number) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? i : i + 1;
  };
  const drop = (index: number) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const type = e.dataTransfer.getData(DRAG_NEW) as BlockType;
    const moveId = e.dataTransfer.getData(DRAG_MOVE);
    // Só um interativo por etapa: soltar um segundo não faz nada.
    if (type && (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(type) && blocks.some((b) => (INTERACTIVE_BLOCK_TYPES as readonly string[]).includes(b.type))) return;
    if (type && needsOffer(type) && !offerIds[0]) return;
    if (type) {
      const created = newBlock(type);
      const block = withOffer(created, offerIds[0]);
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
        over === index ? "h-8 bg-[var(--q-primary)] text-[var(--q-on-primary)]" : last ? "min-h-6" : ""
      }`}
      // O vão tem a altura do espaço entre blocos da etapa: a prévia fica do tamanho da página.
      style={over === index || last ? undefined : { height: Math.max(gap, 6) }}
    >
      {over === index && "Soltar aqui"}
    </div>
  );

  // Bloco escolhível da prévia. `place` marca onde ele fica na página de verdade (começo, fim, preso embaixo).
  const renderBlock = (block: Block, place: Placement) => {
    const i = blocks.indexOf(block);
    const inner = block.type === "columns" && block.columns.some((c) => c.some((b) => b.id === activeBlockId));
    const active = block.id === activeBlockId;
    const hiddenHere = block.type === "button" && block.action.type === "advance" ? advanceHidden : undefined;
    return (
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
        onDragOver={(e) => {
          if (!accepts(e)) return;
          e.preventDefault();
          const index = indexAt(e, i);
          if (over !== index) setOver(index);
        }}
        onDrop={(e) => drop(indexAt(e, i))(e)}
        onClick={(e) => pick(block, e)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onActiveBlock(block.id);
          }
        }}
        className={`cursor-grab rounded-[calc(var(--q-radius)+4px)] outline-2 outline-offset-4 active:cursor-grabbing ${
          active ? "outline outline-[#2d5bff]" : inner ? "outline outline-dashed outline-[#2d5bff]/50" : "hover:outline hover:outline-[#2d5bff]/40"
        }`}
      >
        {/* flow-root: a margem do bloco fica dentro da área clicável, sem vazar para o vizinho. */}
        <div className="pointer-events-none relative flow-root">
          {hiddenHere && (
            <span data-chrome="" className="absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white" title={hiddenHere}>
              Não aparece nesta etapa
            </span>
          )}
          {place !== "fluxo" && (
            <span data-chrome="" className="absolute -top-2 left-0 z-10 rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-semibold text-white" title="Onde fica na página: muda na aba Estilo, em Posição">
              {PLACE_LABELS[place]}
            </span>
          )}
          {hasRules(block) && (
            <span data-chrome="" className="absolute -top-2 right-0 z-10 rounded-full bg-[#2d5bff] px-2 py-0.5 text-[10px] font-semibold text-white" title="Tem regra de exibição: use Testar como a pessoa">
              Regra
            </span>
          )}
          {block.type === "media" && !block.media && !block.externalImage ? (
            <div className="flex h-32 items-center justify-center rounded-[var(--q-radius)] border border-dashed border-current/30 text-sm opacity-70">
              Imagem: escolha no painel
            </div>
          ) : block.type === "voiceNote" && !block.voiceNote.audio ? (
            <div className="flex h-16 items-center justify-center rounded-[var(--q-radius)] border border-dashed border-current/30 text-sm opacity-70">
              Áudio do WhatsApp: envie o áudio no painel
            </div>
          ) : isFixedBlock(block) ? (
            <div className="flex h-10 items-center justify-center rounded-[var(--q-radius)] border border-dashed border-current/30 text-xs opacity-70">
              📌 Imagem fixa: arraste direto na tela
            </div>
          ) : (
            <BlockView block={block} ctx={ctx} cloudName={cloudName} blockStyles={blockStyles} locale={locale} stepId={step.id} loopPreview />
          )}
          {(active || inner) && <SpacingOverlay targetId={inner ? activeBlockId! : undefined} watch={block} />}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-full flex-col px-4 pb-4" style={FONT_VARS} onDragEnd={() => setOver(null)}>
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
      {simulated.length > 0 && (
        <div className="mt-3 grid gap-1.5 rounded-lg border border-dashed border-current/30 p-2 text-[11px]">
          <span className="font-semibold">Simular resposta</span>
          {simulated.map((q) => (
            <label key={q.id} className="grid gap-0.5">
              <span className="truncate opacity-70">{q.name}</span>
              <select
                value={sim[q.id] ?? ""}
                onChange={(e) => setSim({ ...sim, [q.id]: e.target.value })}
                className="rounded border border-current/30 bg-transparent px-1.5 py-1 text-[11px]"
              >
                <option value="">Sem resposta</option>
                {q.options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
      <div className="pt-6" />
      {blocks.length === 0 && (
        <p className="rounded-[var(--q-radius)] border border-dashed border-current/30 p-4 text-center text-sm opacity-70">
          Arraste blocos do painel para cá
        </p>
      )}
      {/* Mesmo esqueleto da página: grupo principal (topo, centro ou base), grupo "No fim" e rodapé, com as
          mesmas margens automáticas. Assim Montar e Testar alinham igual. */}
      <div className="flex flex-1 flex-col">
        <div ref={areaRef} className={`relative flex flex-col ${ALIGN_CLASS[step.verticalAlign ?? "top"]}`}>
          {/* Na ordem da página: "No começo" antes dos outros, depois os que seguem a ordem. */}
          {[...blocks.filter((b) => placementOf(b, blockStyles) === "inicio"), ...blocks.filter((b) => placementOf(b, blockStyles) === "fluxo")].map((block) => [
            zone(blocks.indexOf(block)),
            renderBlock(block, placementOf(block, blockStyles)),
          ])}
          {zone(blocks.length, true)}
          <div className="pointer-events-none absolute inset-0 z-10">
            {blocks.filter(isFixedBlock).map((block) => (
              <FixedImage
                key={block.id}
                block={block}
                ctx={ctx}
                cloudName={cloudName}
                active={block.id === activeBlockId}
                areaRef={areaRef}
                onSelect={() => onActiveBlock(block.id)}
                onUpdate={updateBlock}
              />
            ))}
          </div>
        </div>
        {ending.length > 0 && (
          <div className="mt-auto flex flex-col pt-4" style={{ gap }}>
            {ending.map((block) => renderBlock(block, "fim"))}
          </div>
        )}
        {(footer.length > 0 || autoButton) && (
          <div className={`grid gap-2 pt-6 ${ending.length ? "" : "mt-auto"}`}>
            {footer.map((block) => renderBlock(block, "rodape"))}
            {/* Botão automático: aparece quando a página também mostra (sem Botão que avança, e a etapa pede botão). */}
            {autoButton && (
              <QuizButton tabIndex={-1} className="pointer-events-none">
                {step.ctaLabel ?? "Continuar"}
              </QuizButton>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
