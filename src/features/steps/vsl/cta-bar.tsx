"use client";

import type { ReactNode } from "react";
import { QuizButton } from "@/features/runtime/components/quiz-button";
import { ctaAnimationClass, type CtaAnimation } from "./cta-style";

type Props = {
  sticky: boolean;
  animation: CtaAnimation;
  onClick: () => void;
  children: ReactNode;
  note?: ReactNode; // aviso só do preview do Studio
};

// Botão de compra da VSL. Fixo: gruda no rodapé da tela (sticky, não fixed, para funcionar também
// dentro da moldura de celular do preview, que tem rolagem própria) com o fundo da página em degradê
// por trás, então nunca some atrás do vídeo. Não fixo: fica logo abaixo do vídeo, como antes.
export function CtaBar({ sticky, animation, onClick, children, note }: Props) {
  const wrapper = sticky
    ? "sticky bottom-0 z-20 -mx-4 mt-auto bg-gradient-to-t from-[var(--q-bg)] via-[var(--q-bg)] to-transparent px-4 pt-6 pb-[max(1rem,env(safe-area-inset-bottom))]"
    : "mt-6";
  return (
    <div className={wrapper} data-cta-sticky={sticky || undefined}>
      {/* A entrada (fade/zoom) fica no contêiner e o loop no botão: são duas propriedades `animation`. */}
      <div className="animate-in fade-in zoom-in-95 mx-auto w-full max-w-md">
        <QuizButton className={`bg-[var(--q-accent)]! text-lg text-[var(--q-on-accent)]! shadow-lg ${ctaAnimationClass(animation)}`} onClick={onClick}>
          {children}
        </QuizButton>
        {note}
      </div>
    </div>
  );
}
