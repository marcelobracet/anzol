"use client";

import { Check } from "lucide-react";
import { useEffect, useRef } from "react";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import type { Block } from "./schema";
import { useStepFlow } from "./step-flow";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type PercentagesBlock = Extract<Block, { type: "percentages" }>;
type Colors = PercentagesBlock["colors"];

// A cor segue o valor mostrado: até 33 usa low, até 66 usa mid, acima usa high.
export const colorFor = (value: number, colors: Colors) => (value <= 33 ? colors.low : value <= 66 ? colors.mid : colors.high);

// Quando cada item começa e termina (ms desde o início). Em "stagger", cada um começa na metade do anterior.
export function schedule(count: number, durationMs: number, start: PercentagesBlock["start"]) {
  return Array.from({ length: count }, (_, i) => {
    const from = start === "stagger" ? (i * durationMs) / 2 : 0;
    return { from, to: from + durationMs };
  });
}

// Valor mostrado no instante t: sobe com desaceleração até o final.
export function valueAt(t: number, slot: { from: number; to: number }, target: number): number {
  if (t <= slot.from) return 0;
  if (t >= slot.to) return target;
  const p = (t - slot.from) / (slot.to - slot.from);
  return Math.round(target * (1 - (1 - p) ** 3));
}

export const reducedMotionNow = () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

const RING = 2 * Math.PI * 42; // circunferência do anel (r = 42 no viewBox 100)

type Props = { block: PercentagesBlock; ctx: InterpolationContext; look?: BlockStyle; loop?: boolean };

/**
 * Número e desenho saem do mesmo valor: um requestAnimationFrame escreve o texto e a variável CSS no mesmo quadro,
 * sem re-render do React. Começa quando 40% do bloco aparece (ou ao abrir a etapa, se segura o botão).
 */
export function PercentagesView({ block, ctx, look, loop = false }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const { lock } = useStepFlow();
  // "ring" mostra só o primeiro; os outros ficam guardados se a pessoa trocar de formato.
  const items = block.format === "ring" ? block.items.slice(0, 1) : block.items;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const items = block.format === "ring" ? block.items.slice(0, 1) : block.items;
    const slots = schedule(items.length, block.durationMs, block.start);
    const end = Math.max(...slots.map((s) => s.to));
    const paint = (t: number) => {
      items.forEach((item, i) => {
        const v = valueAt(t, slots[i], item.value);
        const node = el.querySelector<HTMLElement>(`[data-item="${i}"]`);
        if (!node) return;
        node.style.setProperty("--p", String(v));
        node.style.setProperty("--c", colorFor(v, block.colors));
        const number = node.querySelector<HTMLElement>("[data-number]");
        if (number) number.textContent = `${v}%`;
        node.toggleAttribute("data-done", t >= slots[i].to);
      });
    };
    if (reducedMotionNow()) {
      paint(end);
      lock(block.id, false);
      return;
    }
    if (block.lockButton) lock(block.id, true);
    let raf = 0;
    let started = 0;
    const tick = (now: number) => {
      if (!started) started = now;
      const t = now - started;
      paint(t);
      if (t < end) raf = requestAnimationFrame(tick);
      else if (loop) {
        // Na prévia do Studio, repete depois de uma pausa.
        started = 0;
        setTimeout(() => (raf = requestAnimationFrame(tick)), 1200);
      } else lock(block.id, false);
    };
    const go = () => (raf = requestAnimationFrame(tick));
    paint(0);
    if (block.lockButton || typeof IntersectionObserver === "undefined") {
      go();
      return () => {
        cancelAnimationFrame(raf);
        lock(block.id, false);
      };
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          go();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
    // A animação roda uma vez por visita à etapa: só recomeça se o conteúdo mudar.
  }, [block.id, block.format, block.items, block.durationMs, block.start, block.lockButton, block.colors, loop, lock]);

  const caption = block.caption ? interpolate(block.caption, ctx) : undefined;
  // O leitor de tela recebe só o valor final, nunca a contagem.
  const label = items.map((i) => `${interpolate(i.label, ctx)}: ${i.value}%`).join(". ");
  const box = blockStyleCss(look ? { ...look, position: undefined } : undefined);
  const check = block.showCheck && (
    <Check className="size-4 text-[var(--c)] opacity-0 transition-opacity duration-200 group-data-[done]:opacity-100" aria-hidden />
  );

  return (
    <div ref={root} role="img" aria-label={label} className={animationClass(look) || undefined}>
      {block.format === "bars" ? (
        <div className="grid gap-3 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4" style={box}>
          {items.map((item, i) => (
            <div key={item.id} data-item={i} className="group grid gap-1.5" style={{ ["--p" as string]: 0, ["--c" as string]: block.colors.low }} aria-hidden>
              <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span>{interpolate(item.label, ctx)}</span>
                <span className="flex items-center gap-1">
                  {check}
                  <span data-number className="tabular-nums text-[var(--c)] transition-colors duration-200">
                    0%
                  </span>
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[var(--q-bg)]">
                <div className="h-full rounded-full bg-[var(--c)] transition-colors duration-200" style={{ width: "calc(var(--p) * 1%)" }} />
              </div>
            </div>
          ))}
          {caption && <p className="text-center text-xs opacity-70">{caption}</p>}
        </div>
      ) : (
        <div className={`grid gap-3 ${block.format === "cards" && items.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
          {items.map((item, i) => (
            <div
              key={item.id}
              data-item={i}
              aria-hidden
              className="group grid justify-items-center gap-2 rounded-[var(--q-radius)] bg-[var(--q-surface)] p-4 text-center"
              style={{ ["--p" as string]: 0, ["--c" as string]: block.colors.low, ...box }}
            >
              <div className={`relative ${block.format === "ring" ? "w-40" : "w-24"}`}>
                <svg viewBox="0 0 100 100" className="-rotate-90">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="var(--q-bg)" strokeWidth="10" />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="var(--c)"
                    strokeWidth="10"
                    strokeLinecap="round"
                    strokeDasharray={RING}
                    style={{ strokeDashoffset: `calc(${RING} - ${RING} * var(--p) / 100)`, transition: "stroke 200ms" }}
                  />
                </svg>
                <div className="absolute inset-0 grid place-content-center">
                  <span data-number className={`font-extrabold tabular-nums ${block.format === "ring" ? "text-3xl" : "text-xl"}`}>
                    0%
                  </span>
                  {caption && <span className="text-[10px] opacity-70">{caption}</span>}
                </div>
              </div>
              <span className="flex items-center gap-1 text-sm font-semibold">
                {check}
                {interpolate(item.label, ctx)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
