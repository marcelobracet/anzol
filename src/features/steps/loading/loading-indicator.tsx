import type { LoadingIndicator as Style } from "./schema";

const RING_RADIUS = 54;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type Props = { style: Style; percent: number };

// Indicador de progresso da etapa de carregamento; o estilo vem do editor.
export function LoadingIndicator({ style, percent }: Props) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-indicator={style}
      className={style === "bar" ? "mt-8 w-full" : "mb-6 flex justify-center"}
    >
      {style === "bar" && <Bar percent={percent} />}
      {style === "circle" && <Ring percent={percent} />}
      {style === "percent" && <p className="text-6xl font-bold tabular-nums">{percent}%</p>}
      {style === "spinner" && (
        <div className="size-16 animate-spin rounded-full border-4 border-[var(--q-surface)] border-t-[var(--q-primary)]" />
      )}
    </div>
  );
}

function Bar({ percent }: { percent: number }) {
  return (
    <>
      <div className="h-3 w-full overflow-hidden rounded-full bg-[var(--q-surface)]">
        <div className="h-full bg-[var(--q-primary)] transition-[width] duration-100 ease-linear" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm font-semibold tabular-nums">{percent}%</p>
    </>
  );
}

function Ring({ percent }: { percent: number }) {
  const offset = RING_CIRCUMFERENCE * (1 - percent / 100);
  return (
    <div className="relative size-48">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={RING_RADIUS} fill="none" strokeWidth="6" className="stroke-[var(--q-surface)]" />
        <circle
          cx="60"
          cy="60"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={offset}
          className="stroke-[var(--q-primary)] transition-[stroke-dashoffset] duration-100 ease-linear"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-5xl font-bold tabular-nums">{percent}%</span>
    </div>
  );
}
