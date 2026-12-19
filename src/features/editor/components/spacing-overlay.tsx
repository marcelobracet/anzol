"use client";

import { useLayoutEffect, useRef, useState } from "react";

type Rect = { left: number; top: number; width: number; height: number };
type Edges = { top: number; right: number; bottom: number; left: number };
type Measure = { box: Rect; margin: Edges; padding: Edges };

const px = (v: string) => Math.max(0, Number.parseFloat(v) || 0);
const edges = (css: CSSStyleDeclaration, kind: "margin" | "padding"): Edges => ({
  top: px(css.getPropertyValue(`${kind}-top`)),
  right: px(css.getPropertyValue(`${kind}-right`)),
  bottom: px(css.getPropertyValue(`${kind}-bottom`)),
  left: px(css.getPropertyValue(`${kind}-left`)),
});

// O elemento do bloco e a caixa da margem: com margem, o bloco vem dentro de [data-q-margin].
function measure(host: HTMLElement, targetId: string | undefined, scale: number): Measure | null {
  // Marcas do editor (selo de regra, esta camada) têm data-chrome e não são o bloco.
  const root = targetId
    ? host.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(targetId)}"]`)?.firstElementChild
    : [...host.children].find((el) => !(el instanceof HTMLElement) || el.dataset.chrome === undefined);
  if (!(root instanceof HTMLElement)) return null;
  const wrapped = root.dataset.qMargin !== undefined;
  const content = wrapped ? root.firstElementChild : root;
  if (!(content instanceof HTMLElement)) return null;
  const base = host.getBoundingClientRect();
  const r = content.getBoundingClientRect();
  // A prévia é um celular reduzido (transform: scale): medidas da tela voltam para px da página.
  const box = { left: (r.left - base.left) / scale, top: (r.top - base.top) / scale, width: r.width / scale, height: r.height / scale };
  const margin = edges(getComputedStyle(wrapped ? root : content), "margin");
  // Margem automática (centralizar com largura) não é espaço que a pessoa definiu.
  if (!wrapped) {
    margin.left = 0;
    margin.right = 0;
  }
  return { box, margin, padding: edges(getComputedStyle(content), "padding") };
}

function Band({ rect, tone, value }: { rect: Rect; tone: "margin" | "padding"; value: number }) {
  if (rect.width <= 0 || rect.height <= 0) return null;
  return (
    <div
      className={`absolute flex items-center justify-center text-[9px] font-semibold tabular-nums ${
        tone === "margin" ? "bg-amber-400/35 text-amber-900" : "bg-emerald-400/35 text-emerald-900"
      }`}
      style={rect}
    >
      {value >= 10 && value}
    </div>
  );
}

// Como o inspetor do navegador: laranja é a margem, verde o espaço interno do bloco escolhido.
// `watch` muda a cada edição do bloco, para medir de novo.
export function SpacingOverlay({ targetId, watch }: { targetId?: string; watch: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  const [m, setM] = useState<Measure | null>(null);
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const run = () => {
      const scale = host.getBoundingClientRect().width / (host.offsetWidth || 1) || 1;
      setM(measure(host, targetId, scale));
    };
    run();
    const observer = new ResizeObserver(run);
    observer.observe(host);
    return () => observer.disconnect();
  }, [targetId, watch]);

  const bands = m
    ? (() => {
        const { box: b, margin: mg, padding: pd } = m;
        const outer = { left: b.left - mg.left, top: b.top - mg.top, width: b.width + mg.left + mg.right };
        return [
          { tone: "margin" as const, value: mg.top, rect: { left: outer.left, top: outer.top, width: outer.width, height: mg.top } },
          { tone: "margin" as const, value: mg.bottom, rect: { left: outer.left, top: b.top + b.height, width: outer.width, height: mg.bottom } },
          { tone: "margin" as const, value: mg.left, rect: { left: outer.left, top: b.top, width: mg.left, height: b.height } },
          { tone: "margin" as const, value: mg.right, rect: { left: b.left + b.width, top: b.top, width: mg.right, height: b.height } },
          { tone: "padding" as const, value: pd.top, rect: { left: b.left, top: b.top, width: b.width, height: pd.top } },
          { tone: "padding" as const, value: pd.bottom, rect: { left: b.left, top: b.top + b.height - pd.bottom, width: b.width, height: pd.bottom } },
          { tone: "padding" as const, value: pd.left, rect: { left: b.left, top: b.top + pd.top, width: pd.left, height: b.height - pd.top - pd.bottom } },
          { tone: "padding" as const, value: pd.right, rect: { left: b.left + b.width - pd.right, top: b.top + pd.top, width: pd.right, height: b.height - pd.top - pd.bottom } },
        ];
      })()
    : [];
  return (
    <div ref={ref} data-chrome="" aria-hidden className="pointer-events-none absolute inset-0 z-20">
      {bands.map((band, i) => (
        <Band key={i} {...band} />
      ))}
      {m && targetId && <div className="absolute rounded-sm outline-2 outline-[#2d5bff] outline" style={m.box} />}
    </div>
  );
}
