"use client";

import { useEffect, useState } from "react";
import type { Offer } from "@/features/quiz/document/schema";
import { t } from "@/features/runtime/i18n";
import { interpolate, type InterpolationContext } from "@/features/runtime/interpolate";
import { countdown, type Countdown } from "../offer-timer/countdown";
import type { Block } from "./schema";
import { animationClass, blockStyleCss, type BlockStyle } from "./style";

type TimerBlock = Extract<Block, { type: "timer" }>;
const UNITS = ["days", "hours", "minutes", "seconds"] as const;

// Contador da oferta. Vencido, o título some e o expiredText entra no lugar.
export function TimerBlockView({ block, ctx, offers = [], locale = "pt", look }: { block: TimerBlock; ctx: InterpolationContext; offers?: Offer[]; locale?: string; look?: BlockStyle }) {
  const offer = offers.find((o) => o.id === block.offerId);
  // Calculado só no cliente: o HTML do servidor não sabe a hora de quem abre.
  const [remaining, setRemaining] = useState<Countdown | null>(null);
  useEffect(() => {
    const update = () => setRemaining(countdown(offer?.promo?.expiresAt, new Date()));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [offer?.promo?.expiresAt]);
  return (
    <div className={`text-center ${animationClass(look)}`} style={blockStyleCss(look)}>
      {remaining?.expired ? (
        <p className="text-xl font-semibold text-balance">{interpolate(block.expiredText, ctx)}</p>
      ) : (
        <>
          {block.title && <h1 className="text-2xl leading-tight font-bold text-balance">{interpolate(block.title, ctx)}</h1>}
          <div className={`grid w-full grid-cols-4 gap-2 ${block.title ? "mt-6" : ""}`} role="timer" aria-live="off">
            {UNITS.map((unit) => (
              <div key={unit} className="min-w-0 rounded-[var(--q-radius)] bg-[var(--q-surface)] px-1 py-3">
                <span className={`block font-bold tabular-nums ${remaining && remaining[unit] > 999 ? "text-xl" : "text-3xl"}`}>{remaining ? String(remaining[unit]).padStart(2, "0") : "--"}</span>
                <span className="text-xs opacity-70">{t(locale, unit)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
