"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { BlockView, mediaWidth, pickMedia } from "@/features/steps/blocks/blocks-view";
import { DEFAULT_FIXED_WIDTH, fixedPlacementCss, moveFixed, resizeFixed, type Box, type FixedPosition } from "@/features/steps/blocks/style";
import type { Block } from "@/features/steps/blocks/schema";
import type { InterpolationContext } from "@/features/runtime/interpolate";

type MediaBlock = Extract<Block, { type: "media" }>;
export type FixedBlock = MediaBlock & { position: FixedPosition };

// Largura em % vale para a imagem padrão e para todas as variações (a caixa na tela é uma só).
export function withWidth(block: FixedBlock, width: number): FixedBlock {
  const apply = <M,>(media: M): M => (media && typeof media === "object" && "displayWidth" in media ? { ...media, displayWidth: width >= 100 ? undefined : width } : media);
  return { ...block, media: apply(block.media), variants: block.variants?.map((v) => ({ ...v, media: apply(v.media) })) };
}

type Drag =
  | { kind: "move"; x: number; y: number; start: FixedPosition }
  | { kind: "resize"; side: "left" | "right"; x: number; start: FixedPosition; width: number };

const CORNERS = [
  { side: "left", cls: "-top-1.5 -left-1.5 cursor-nwse-resize", label: "Redimensionar pelo canto superior esquerdo" },
  { side: "right", cls: "-top-1.5 -right-1.5 cursor-nesw-resize", label: "Redimensionar pelo canto superior direito" },
  { side: "left", cls: "-bottom-1.5 -left-1.5 cursor-nesw-resize", label: "Redimensionar pelo canto inferior esquerdo" },
  { side: "right", cls: "-right-1.5 -bottom-1.5 cursor-nwse-resize", label: "Redimensionar pelo canto inferior direito" },
] as const;

// Imagem fixa na prévia: arrasta para mover, alças nos cantos para redimensionar, setas movem 1 px (Shift: 10 px).
export function FixedImage({
  block,
  ctx,
  cloudName,
  active,
  areaRef,
  onSelect,
  onUpdate,
}: {
  block: FixedBlock;
  ctx: InterpolationContext;
  cloudName?: string;
  active: boolean;
  areaRef: RefObject<HTMLElement | null>;
  onSelect: () => void;
  onUpdate: (block: FixedBlock) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const width = mediaWidth(pickMedia(block, ctx)) ?? DEFAULT_FIXED_WIDTH;
  const box = (): Box => {
    const r = areaRef.current?.getBoundingClientRect();
    return { width: r?.width ?? 0, height: r?.height ?? 0 };
  };

  const begin = (e: PointerEvent, next: Drag) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = next;
    onSelect();
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === "move") {
      onUpdate({ ...block, position: moveFixed(d.start, e.clientX - d.x, e.clientY - d.y, box()) });
    } else {
      const r = resizeFixed(d.start, d.width, e.clientX - d.x, d.side, box());
      onUpdate({ ...withWidth(block, r.width), position: r.position });
    }
  };
  const end = () => {
    drag.current = null;
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const delta = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!delta) return;
    e.preventDefault();
    onUpdate({ ...block, position: moveFixed(block.position, delta[0], delta[1], box()) });
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Imagem fixa: arraste para mover, setas movem 1 px (Shift 10 px)"
      className={`pointer-events-auto cursor-move touch-none outline-2 outline-offset-0 ${active ? "outline outline-[#2d5bff]" : "hover:outline hover:outline-[#2d5bff]/40"}`}
      style={fixedPlacementCss(block.position, width)}
      onPointerDown={(e) => begin(e, { kind: "move", x: e.clientX, y: e.clientY, start: block.position })}
      onPointerMove={onMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKey}
      onFocus={onSelect}
    >
      <div className="pointer-events-none">
        <BlockView block={block} ctx={ctx} cloudName={cloudName} />
      </div>
      {active &&
        CORNERS.map((c) => (
          <span
            key={c.label}
            aria-hidden
            title={c.label}
            className={`absolute size-3 rounded-sm border-2 border-[#2d5bff] bg-white ${c.cls}`}
            onPointerDown={(e) => begin(e, { kind: "resize", side: c.side, x: e.clientX, start: block.position, width })}
            onPointerMove={onMove}
            onPointerUp={end}
            onPointerCancel={end}
          />
        ))}
    </div>
  );
}
