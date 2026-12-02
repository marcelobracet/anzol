import type { Ga4Event } from "../ga4-events";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let loadedId: string | null = null;

// Snippet oficial do gtag.js, carregado só depois do consentimento (mesma regra do Pixel).
// page_view e tempo de engajamento são automáticos; scroll 90% vem da medição otimizada.
export function loadGa4(measurementId: string, context: Record<string, string>): void {
  if (loadedId === measurementId) return;
  loadedId = measurementId;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params -- formato exigido pelo gtag.js
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", measurementId, context);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);
}

export function ga4Send(event: Ga4Event): void {
  window.gtag?.("event", event.name, event.params);
}

export const SCROLL_MILESTONES = [25, 50, 75, 100] as const;

export function newScrollMilestones(reached: ReadonlySet<number>, percent: number): number[] {
  return SCROLL_MILESTONES.filter((m) => percent >= m && !reached.has(m));
}

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

/** Scroll por marcos e erros de JavaScript da página. Devolve a função que desliga os ouvintes. */
export function watchPage(send: (event: Ga4Event) => void): () => void {
  const reached = new Set<number>();
  let scheduled = false;
  const measure = () => {
    scheduled = false;
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const percent = scrollable <= 0 ? 100 : Math.round((window.scrollY / scrollable) * 100);
    for (const m of newScrollMilestones(reached, percent)) {
      reached.add(m);
      send({ name: "scroll_depth", params: { percent_scrolled: m } });
    }
  };
  const onScroll = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(measure);
  };
  const onError = (e: ErrorEvent) => send({ name: "app_error", params: { error_source: "window", error_message: (e.message || "erro").replace(EMAIL, "[email]").slice(0, 100) } });
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("error", onError);
  return () => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("error", onError);
  };
}
