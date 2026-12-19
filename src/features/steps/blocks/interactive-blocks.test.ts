import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { offerUsage } from "@/features/editor/offer-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import { interactiveOf, offersOf, timerOf } from "../interactive";
import type { Step } from "../schema";
import { BlocksView } from "./blocks-view";
import { convertToBlocks } from "./convert";
import { BlocksStep } from "./schema";

const full = () => QuizDocument.parse(fullDocumentInput());
const stepOf = (id: string) => full().steps.find((s) => s.id === id)!;
const converted = (id: string) => {
  const doc = full();
  return QuizDocument.parse({ ...doc, steps: doc.steps.map((s) => (s.id === id ? convertToBlocks(s)!.step : s)) });
};

function render(step: BlocksStep, isLast = false) {
  const doc = full();
  return renderToStaticMarkup(
    createElement(BlocksView, {
      step,
      ctx: { steps: doc.steps, answers: {} },
      dispatch: () => {},
      isFirst: false,
      isLast,
      runtime: { locale: "pt", offers: doc.offers, embedded: true, purchasesEndpoint: null, track: (async () => ({ ok: true })) as never, onLead: () => {} },
    }),
  );
}

describe("Formulário, Carregamento e Contador em bloco", () => {
  it("formulário e opções na mesma etapa falham", () => {
    const step = {
      id: "b_page",
      type: "blocks",
      name: "B",
      blocks: [
        { id: "blk_1", type: "options", selection: { mode: "single" }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }] },
        { id: "blk_2", type: "loading", messages: [{ text: "x", durationMs: 500 }] },
      ],
    };
    expect(BlocksStep.safeParse(step).success).toBe(false);
  });

  it("Captura de lead convertida: campos, aceite e botão; interactiveOf devolve o Core com o texto do botão", () => {
    const original = stepOf("lead_1") as Extract<Step, { type: "leadForm" }>;
    const { step } = convertToBlocks(original)!;
    expect(BlocksStep.safeParse(step).success).toBe(true);
    expect(step.blocks.map((b) => b.type)).toEqual(original.subtitle ? ["title", "text", "leadForm", "button"] : ["title", "leadForm", "button"]);
    const i = interactiveOf(step);
    expect(i?.kind === "leadForm" && i.core).toEqual({ fields: original.fields, consent: original.consent, ctaLabel: original.ctaLabel });
    const html = render(step);
    // O formulário carrega sob demanda: no servidor fica o espaço reservado, sem pular layout.
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain(original.ctaLabel);
  });

  it("Carregamento convertido: centralizado, mensagens iguais, sem botão", () => {
    const original = stepOf("load_1") as Extract<Step, { type: "loading" }>;
    const { step } = convertToBlocks(original)!;
    expect(step.verticalAlign).toBe("center");
    expect(interactiveOf(step)).toEqual({ kind: "loading", core: { messages: original.messages } });
    const html = render(step);
    expect(html).toContain('role="progressbar"');
    expect(html).not.toContain("<button");
  });

  it("Contador convertido: título dentro do bloco, oferta e botão; na última etapa leva ao checkout", () => {
    const original = stepOf("timer_1") as Extract<Step, { type: "offerTimer" }>;
    const { step } = convertToBlocks(original)!;
    expect(step.blocks[0]).toMatchObject({ type: "timer", offerId: "offer_main", title: original.title, expiredText: original.expiredText });
    expect(timerOf(step)).toEqual({ offerId: "offer_main", expiredText: original.expiredText, ctaLabel: original.ctaLabel });
    expect(render(step, true)).toContain(original.ctaLabel);
  });

  it("regras de publicação do contador valem para o bloco", () => {
    const doc = converted("timer_1");
    const noPromo = { ...doc, offers: doc.offers.map((o) => ({ ...o, promo: undefined })) };
    expect(validateForPublish(noPromo as QuizDocument).map((i) => i.code)).toContain("offer-timer-without-expiry");
  });

  it("uso da oferta conta o contador em bloco e os botões de checkout", () => {
    const doc = converted("timer_1");
    expect(offersOf(doc.steps.find((s) => s.id === "timer_1")!)).toEqual(["offer_main"]);
    expect(offerUsage(doc, "offer_main")).toBe(offerUsage(full(), "offer_main"));
  });
});
