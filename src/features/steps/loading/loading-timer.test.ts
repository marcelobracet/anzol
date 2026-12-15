import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startLoadingTimer } from "./loading-timer";

describe("startLoadingTimer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("avança ao fim fora da prévia", () => {
    const onDone = vi.fn();
    startLoadingTimer({
      totalMs: 1000,
      embedded: false,
      isLast: false,
      onElapsed: vi.fn(),
      onDone,
    });
    vi.advanceTimersByTime(999);
    expect(onDone).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("não avança quando é a última etapa", () => {
    const onDone = vi.fn();
    startLoadingTimer({
      totalMs: 1000,
      embedded: false,
      isLast: true,
      onElapsed: vi.fn(),
      onDone,
    });
    vi.advanceTimersByTime(5000);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("na prévia não avança e a barra reinicia em loop", () => {
    const onDone = vi.fn();
    const onElapsed = vi.fn();
    startLoadingTimer({
      totalMs: 1000,
      embedded: true,
      isLast: false,
      onElapsed,
      onDone,
    });
    vi.advanceTimersByTime(3500);
    expect(onDone).not.toHaveBeenCalled();
    expect(onElapsed).toHaveBeenCalledWith(0);
    expect(
      Math.max(...onElapsed.mock.calls.map((c) => c[0] as number)),
    ).toBeLessThan(1000);
  });

  it("cancela os timers", () => {
    const onDone = vi.fn();
    const stop = startLoadingTimer({
      totalMs: 1000,
      embedded: false,
      isLast: false,
      onElapsed: vi.fn(),
      onDone,
    });
    stop();
    vi.advanceTimersByTime(2000);
    expect(onDone).not.toHaveBeenCalled();
  });
});
