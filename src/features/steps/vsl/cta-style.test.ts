import { describe, expect, it } from "vitest";
import { CTA_ANIMATIONS, ctaAnimationClass } from "./cta-style";
import { VslStep } from "./schema";

const base = { id: "vsl_1", type: "vsl", name: "VSL", cta: { label: "Quero", showAt: 60, offerId: "offer_main" } };

describe("cta da VSL: flutuante e animação", () => {
  it("documento antigo (sem os campos) vira botão fixo no rodapé com pulse", () => {
    const step = VslStep.parse(base);
    expect(step.cta.sticky).toBe(true);
    expect(step.cta.animation).toBe("pulse");
  });

  it("aceita desligar o fixo e escolher outra animação", () => {
    const step = VslStep.parse({ ...base, cta: { ...base.cta, sticky: false, animation: "shake" } });
    expect(step.cta.sticky).toBe(false);
    expect(step.cta.animation).toBe("shake");
  });

  it("recusa animação desconhecida", () => {
    expect(VslStep.safeParse({ ...base, cta: { ...base.cta, animation: "explode" } }).success).toBe(false);
  });

  it("cada animação tem classe própria e respeita quem pede menos movimento", () => {
    expect(ctaAnimationClass("none")).toBe("");
    const classes = CTA_ANIMATIONS.filter((a) => a !== "none").map(ctaAnimationClass);
    expect(new Set(classes).size).toBe(classes.length);
    for (const c of classes) expect(c).toMatch(/^motion-safe:animate-cta-[a-z]+$/);
  });
});
