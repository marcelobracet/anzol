"use client";

import { Star } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { inScope, type TopBlock } from "@/features/quiz/document/top";
import type { Theme } from "@/features/quiz/document/schema";
import { MediaView } from "@/features/media/components/media-view";
import { animationClass, blockStyleCss } from "@/features/steps/blocks/style";
import type { Step } from "@/features/steps/schema";
import { t } from "../i18n";
import { progress, type QuizState } from "../engine";
import { progressParts, sectionAt, topOrder, topVisible, usesSections } from "../top-layout";

type Props = {
  top: readonly TopBlock[];
  steps: Step[];
  index: number;
  state: QuizState;
  showProgress: boolean;
  allowBack: boolean;
  canGoBack: boolean;
  vslPage: boolean;
  logo?: Theme["logo"];
  cloudName?: string;
  locale: string;
  onBack: () => void;
};

const NOTICE_MS = 4000;

// "Reduzir movimento" do aparelho. No servidor, sem preferência.
const subscribeMotion = (onChange: () => void) => {
  const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
};
const useReducedMotion = () =>
  useSyncExternalStore(subscribeMotion, () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false, () => false);

// Dois textos alternam a cada 4 s, na mesma altura para a página não pular. Com "reduzir movimento", vão juntos.
function Notice({ block, logo, cloudName }: { block: Extract<TopBlock, { type: "notice" }>; logo?: Theme["logo"]; cloudName?: string }) {
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const many = block.messages.length > 1;
  useEffect(() => {
    if (!many || reduced) return;
    const timer = setInterval(() => setAt((i) => (i + 1) % block.messages.length), NOTICE_MS);
    return () => clearInterval(timer);
  }, [many, reduced, block.messages.length]);
  const text = many && reduced ? block.messages.join(" · ") : block.messages[at];
  return (
    <div
      className={`-mx-4 flex h-9 items-center justify-center gap-2 overflow-hidden bg-[var(--q-primary)] px-4 text-xs font-semibold text-[var(--q-on-primary)] ${block.sticky ? "sticky top-0 z-20" : ""} ${animationClass(block.style)}`}
      style={blockStyleCss(block.style)}
    >
      {block.showLogo && logo && (
        <span className="w-12 shrink-0">
          <MediaView media={logo} cloudName={cloudName} sizes="48px" />
        </span>
      )}
      {/* O leitor de tela lê os textos uma vez; a troca visual fica fora dele. */}
      <span className="sr-only">{block.messages.join(". ")}</span>
      <span aria-hidden className="truncate">
        {text}
      </span>
      {block.rating && (
        <span aria-hidden className="flex shrink-0 items-center gap-0.5">
          <Star className="size-3 fill-current" /> {block.rating}
        </span>
      )}
    </div>
  );
}

// O topo configurado no quiz. Sem `settings.top`, o player desenha o de sempre (este componente nem entra).
export function QuizTop({ top, steps, index, state, showProgress, allowBack, canGoBack, vslPage, logo, cloudName, locale, onBack }: Props) {
  const step = steps[index];
  const ctx = { step, steps, showProgress, allowBack, vslPage };
  const section = sectionAt(steps, index);
  return (
    <>
      {topOrder(top)
        .filter((block) => topVisible(block, ctx))
        .map((block) => {
          switch (block.type) {
            case "notice":
              return <Notice key="notice" block={block} logo={logo} cloudName={cloudName} />;
            case "back": {
              const showButton = canGoBack && inScope(block.scope, step.id);
              const center = block.center === "auto" ? (section ? "section" : "logo") : block.center;
              return (
                <header key="back" className={`flex h-14 items-center gap-3 ${animationClass(block.style)}`} style={blockStyleCss(block.style)}>
                  <button type="button" onClick={onBack} aria-label={t(locale, "back")} className={`-ml-2 grid size-10 place-items-center rounded-full text-xl ${showButton ? "" : "invisible"}`}>
                    ←
                  </button>
                  <div className="flex flex-1 justify-center">
                    {center === "logo" && logo && (
                      <div className="w-24">
                        <MediaView media={logo} cloudName={cloudName} priority sizes="96px" />
                      </div>
                    )}
                    {center === "section" && section && <span className="truncate text-sm font-semibold">{section}</span>}
                  </div>
                  <span className="size-10" />
                </header>
              );
            }
            case "progress": {
              const segments = block.shape === "segments" || (block.shape === "auto" && usesSections(steps));
              if (!segments) {
                return (
                  <div key="progress" className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--q-surface)]" aria-hidden style={blockStyleCss(block.style)}>
                    <div className="h-full rounded-full bg-[var(--q-primary)] transition-[width] duration-300" style={{ width: `${Math.round(progress({ ...state, index }, steps) * 100)}%` }} />
                  </div>
                );
              }
              return (
                <div key="progress" className="flex w-full gap-1" aria-hidden style={blockStyleCss(block.style)}>
                  {progressParts(steps, index).map((part, i) => (
                    <div key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--q-surface)]">
                      <div className="h-full rounded-full bg-[var(--q-primary)] transition-[width] duration-300" style={{ width: `${Math.round(part.fill * 100)}%` }} />
                    </div>
                  ))}
                </div>
              );
            }
          }
        })}
    </>
  );
}
