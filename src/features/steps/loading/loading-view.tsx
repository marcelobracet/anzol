import { useEffect, useMemo, useState } from "react";
import { MediaView } from "@/features/media/components/media-view";
import { interpolate } from "@/features/runtime/interpolate";
import type { StepViewProps } from "../step-view-props";
import { loadingSchedule, messageAt } from "./schedule";
import { startLoadingTimer } from "./loading-timer";
import type { LoadingStep } from "./schema";

export function LoadingView({
  step,
  ctx,
  dispatch,
  cloudName,
  isFirst,
  isLast,
  runtime,
}: StepViewProps<LoadingStep>) {
  const schedule = useMemo(
    () => loadingSchedule(step.messages),
    [step.messages],
  );
  const [elapsed, setElapsed] = useState(0);

  useEffect(
    () =>
      startLoadingTimer({
        totalMs: schedule.totalMs,
        embedded: runtime.embedded,
        isLast,
        onElapsed: setElapsed,
        onDone: () => dispatch({ type: "next" }),
      }),
    [schedule.totalMs, dispatch, isLast, runtime.embedded],
  );

  const percent = Math.min(100, Math.round((elapsed / schedule.totalMs) * 100));
  const current = schedule.slots[messageAt(schedule, elapsed)];

  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
      {step.media && (
        <div className="mb-6 w-full">
          <MediaView
            media={step.media}
            cloudName={cloudName}
            priority={isFirst}
          />
        </div>
      )}
      <h1 className="text-2xl leading-tight font-bold text-balance">
        {interpolate(step.title, ctx)}
      </h1>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-8 h-3 w-full overflow-hidden rounded-full bg-[var(--q-surface)]"
      >
        <div
          className="h-full bg-[var(--q-primary)] transition-[width] duration-100 ease-linear"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-2 text-sm font-semibold tabular-nums">{percent}%</p>
      <p aria-live="polite" className="mt-4 min-h-6 opacity-80">
        {interpolate(current.text, ctx)}
      </p>
    </div>
  );
}
