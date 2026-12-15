const TICK_MS = 100;

type Options = {
  totalMs: number;
  // Prévia do Studio: não avança, a barra reinicia em loop.
  embedded: boolean;
  isLast: boolean;
  onElapsed: (ms: number) => void;
  onDone: () => void;
};

// Relógio do loading: devolve a função que cancela. Fora da prévia, chama onDone ao fim.
export function startLoadingTimer({
  totalMs,
  embedded,
  isLast,
  onElapsed,
  onDone,
}: Options): () => void {
  let started = performance.now();
  const timer = setInterval(() => {
    let elapsed = performance.now() - started;
    if (embedded && elapsed >= totalMs) {
      started = performance.now();
      elapsed = 0;
    }
    onElapsed(elapsed);
  }, TICK_MS);
  const done = embedded
    ? undefined
    : setTimeout(() => {
        if (!isLast) onDone();
      }, totalMs);
  return () => {
    clearInterval(timer);
    if (done) clearTimeout(done);
  };
}
