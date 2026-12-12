import { useEffect, useMemo, useState } from "react";
import { MediaView } from "@/features/media/components/media-view";
import { interpolate } from "@/features/runtime/interpolate";
import type { StepViewProps } from "../step-view-props";
import { LoadingIndicator } from "./loading-indicator";
import { loadingSchedule, messageAt } from "./schedule";
import type { LoadingStep } from "./schema";

const TICK_MS = 100;

export function LoadingView({ step, ctx, dispatch, cloudName, isFirst, isLast }: StepViewProps<LoadingStep>) {
  const schedule = useMemo(() => loadingSchedule(step.messages), [step.messages]);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = performance.now();
    const timer = setInterval(() => setElapsed(performance.now() - started), TICK_MS);
    const done = setTimeout(() => {
      if (!isLast) dispatch({ type: "next" });
    }, schedule.totalMs);
    return () => {
      clearInterval(timer);
      clearTimeout(done);
    };
  }, [schedule.totalMs, dispatch, isLast]);

  const percent = Math.min(100, Math.round((elapsed / schedule.totalMs) * 100));
  const current = schedule.slots[messageAt(schedule, elapsed)];
  // Barra fica abaixo do título; anel, número e spinner vêm acima, como destaque.
  const indicatorFirst = step.indicator !== "bar";

  return (
    <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
      {step.media && (
        <div className="mb-6 w-full">
          <MediaView media={step.media} cloudName={cloudName} priority={isFirst} />
        </div>
      )}
      {indicatorFirst && <LoadingIndicator style={step.indicator} percent={percent} />}
      <h1 className="text-2xl leading-tight font-bold text-balance">{interpolate(step.title, ctx)}</h1>
      {!indicatorFirst && <LoadingIndicator style={step.indicator} percent={percent} />}
      <p aria-live="polite" className="mt-4 min-h-6 opacity-80">
        {interpolate(current.text, ctx)}
      </p>
    </div>
  );
}
