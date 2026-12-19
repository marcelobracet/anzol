"use client";

import { useState } from "react";
import { Link2, Link2Off } from "lucide-react";
import { MARGIN_RANGE, PADDING_RANGE, paddingSides, type BlockStyle, type Side } from "@/features/steps/blocks/style";
import { allEqual, clamp, shownMargin, withMargin, withPadding } from "../spacing-ops";
import { Section } from "./fields";

const SIDE_LABELS: Record<Side, string> = { top: "em cima", right: "à direita", bottom: "embaixo", left: "à esquerda" };

function SideInput({ side, ring, value, min, max, onChange }: { side: Side; ring: string; value?: number; min: number; max: number; onChange: (v: number | undefined) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={`${ring} ${SIDE_LABELS[side]} (px)`}
      title={`${ring} ${SIDE_LABELS[side]}`}
      placeholder="–"
      min={min}
      max={max}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? undefined : clamp(Number(e.target.value), min, max))}
      className="h-7 w-11 rounded border bg-background px-1 text-center text-xs tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
    />
  );
}

function LinkToggle({ ring, linked, onToggle }: { ring: string; linked: boolean; onToggle: () => void }) {
  const Icon = linked ? Link2 : Link2Off;
  return (
    <button
      type="button"
      aria-pressed={linked}
      aria-label={`${ring}: mesmo valor nos 4 lados`}
      title={linked ? "Mesmo valor nos 4 lados" : "Um valor por lado"}
      onClick={onToggle}
      className={`rounded p-0.5 ${linked ? "text-foreground" : "text-muted-foreground"} hover:bg-muted`}
    >
      <Icon className="size-3.5" aria-hidden />
    </button>
  );
}

type Props = { style: BlockStyle | undefined; onChange: (style: BlockStyle) => void; noPadding?: boolean };

// Caixa como a do inspetor do navegador: margem por fora, espaço interno por dentro, um valor por lado.
// Lado vazio segue o tema. Com o elo ligado, mudar um lado muda os quatro.
export function SpacingFields({ style, onChange, noPadding }: Props) {
  const margin = shownMargin(style);
  const padding = paddingSides(style?.padding);
  const [marginLinked, setMarginLinked] = useState(() => allEqual(margin));
  const [paddingLinked, setPaddingLinked] = useState(() => typeof style?.padding === "number" || allEqual(padding));

  const setMargin = (side: Side, v: number | undefined) =>
    onChange(withMargin(style, marginLinked ? { top: v, right: v, bottom: v, left: v } : { ...margin, [side]: v }));
  const setPadding = (side: Side, v: number | undefined) =>
    onChange(withPadding(style, paddingLinked ? { top: v, right: v, bottom: v, left: v } : { ...padding, [side]: v }));

  const ring = (kind: "margin" | "padding", side: Side) =>
    kind === "margin" ? (
      <SideInput side={side} ring="Margem" value={margin[side]} min={MARGIN_RANGE.min} max={MARGIN_RANGE.max} onChange={(v) => setMargin(side, v)} />
    ) : (
      <SideInput side={side} ring="Espaço interno" value={padding[side]} min={PADDING_RANGE.min} max={PADDING_RANGE.max} onChange={(v) => setPadding(side, v)} />
    );

  return (
    <Section title="Margem e espaço interno">
      <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1 rounded-md border border-dashed border-amber-500/60 bg-amber-500/5 p-1.5 text-[11px]">
        <span className="col-span-3 flex items-center justify-between">
          <span className="flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
            Margem <LinkToggle ring="Margem" linked={marginLinked} onToggle={() => setMarginLinked(!marginLinked)} />
          </span>
          {ring("margin", "top")}
          <span className="w-16" />
        </span>
        {ring("margin", "left")}
        {noPadding ? (
          <div className="grid h-14 place-items-center rounded border bg-background text-muted-foreground">bloco</div>
        ) : (
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-1 rounded border border-emerald-500/60 bg-emerald-500/5 p-1.5">
            <span className="col-span-3 flex items-center justify-between">
              <span className="flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                Interno <LinkToggle ring="Espaço interno" linked={paddingLinked} onToggle={() => setPaddingLinked(!paddingLinked)} />
              </span>
              {ring("padding", "top")}
              <span className="w-14" />
            </span>
            {ring("padding", "left")}
            <div className="grid h-9 place-items-center rounded border bg-background text-muted-foreground">bloco</div>
            {ring("padding", "right")}
            <span className="col-span-3 flex justify-center">{ring("padding", "bottom")}</span>
          </div>
        )}
        {ring("margin", "right")}
        <span className="col-span-3 flex justify-center">{ring("margin", "bottom")}</span>
      </div>
      <p className="text-xs text-muted-foreground">Em px. Vazio segue o tema. A margem aceita valor negativo para encostar no bloco de cima.</p>
    </Section>
  );
}
