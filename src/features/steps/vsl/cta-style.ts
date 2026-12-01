// Animações do botão de compra da VSL. Os keyframes ficam em globals.css (@theme --animate-cta-*).
// As classes ficam escritas por extenso para o Tailwind encontrá-las no código.
// `motion-safe:` desliga a animação para quem pediu "reduzir movimento" no sistema.

export const CTA_ANIMATIONS = ["pulse", "glow", "shake", "bounce", "none"] as const;
export type CtaAnimation = (typeof CTA_ANIMATIONS)[number];

export const CTA_ANIMATION_LABELS: Record<CtaAnimation, string> = {
  pulse: "Pulsar (cresce e encolhe)",
  glow: "Brilho em volta",
  shake: "Balançar de tempos em tempos",
  bounce: "Quicar de tempos em tempos",
  none: "Sem animação",
};

const CLASSES: Record<CtaAnimation, string> = {
  pulse: "motion-safe:animate-cta-pulse",
  glow: "motion-safe:animate-cta-glow",
  shake: "motion-safe:animate-cta-shake",
  bounce: "motion-safe:animate-cta-bounce",
  none: "",
};

export function ctaAnimationClass(animation: CtaAnimation): string {
  return CLASSES[animation];
}
