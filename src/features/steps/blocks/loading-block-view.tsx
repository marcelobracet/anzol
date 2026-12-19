"use client";

import { useEffect, useMemo, useState, type Dispatch } from "react";
import type { QuizAction } from "@/features/runtime/engine";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { startLoadingTimer } from "../loading/loading-timer";
import { loadingSchedule, messageAt } from "../loading/schedule";
import type { Block } from "./schema";
import { useStepFlow } from "./step-flow";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type LoadingBlock = Extract<Block, { type: "loading" }>;

// Barra e mensagens do Carregamento. A etapa avança sozinha no fim; não há botão.
export function LoadingBlockView({
  block,
  ctx,
  dispatch,
  embedded = true,
  isLast = false,
  look,
}: {
  block: LoadingBlock;
  ctx: InterpolationContext;
  dispatch?: Dispatch<QuizAction>;
  embedded?: boolean;
  isLast?: boolean;
  look?: BlockStyle;
}) {
  const schedule = useMemo(() => loadingSchedule(block.messages), [block.messages]);
  const [elapsed, setElapsed] = useState(0);
  const { register } = useStepFlow();
  useEffect(() => {
    register({ ready: false, busy: true });
    return () => register(null);
  }, [register]);
  useEffect(
    () =>
      startLoadingTimer({
        totalMs: schedule.totalMs,
        embedded: embedded || !dispatch,
        isLast,
        onElapsed: setElapsed,
        onDone: () => dispatch?.({ type: "next" }),
      }),
    [schedule.totalMs, dispatch, isLast, embedded],
  );
  const percent = Math.min(100, Math.round((elapsed / schedule.totalMs) * 100));
  const current = schedule.slots[messageAt(schedule, elapsed)];
  return (
    <div className={`text-center ${animationClass(look)}`} style={blockStyleCss(look)}>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-3 w-full overflow-hidden rounded-full bg-[var(--q-surface)]">
        <div className="h-full bg-[var(--q-primary)] transition-[width] duration-100 ease-linear" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-2 text-sm font-semibold tabular-nums">{percent}%</p>
      <p aria-live="polite" className="mt-4 min-h-6 opacity-80">
        {interpolate(current.text, ctx)}
      </p>
    </div>
  );
}
