"use client";

import { useEffect, useRef, useState } from "react";

const MIN_SCALE = 0.4;

// Escala que cabe o frame (width x height) na área disponível, sem nunca ampliar.
export function fitScale(
  available: { width: number; height: number },
  frame: { width: number; height: number },
): number {
  if (available.width <= 0 || available.height <= 0) return 1; // painel oculto: não medir
  const s = Math.min(
    1,
    available.height / frame.height,
    available.width / frame.width,
  );
  return Math.max(MIN_SCALE, s);
}

// Mede o container com ResizeObserver e devolve a escala do frame.
export function useFitScale<T extends HTMLElement>(frame: {
  width: number;
  height: number;
}) {
  const ref = useRef<T>(null);
  const [scale, setScale] = useState(1);
  const { width, height } = frame;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () =>
      setScale(
        fitScale(
          { width: el.clientWidth, height: el.clientHeight },
          { width, height },
        ),
      );
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);
  return { ref, scale };
}
