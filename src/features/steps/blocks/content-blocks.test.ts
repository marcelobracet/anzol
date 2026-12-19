import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { duplicateStep } from "@/features/editor/document-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import { gaStepType, interactiveOf, offersOf, titleOf, videoMediaOf, videoOf } from "../interactive";
import type { Step } from "../schema";
import { BlocksView } from "./blocks-view";
import { convertToBlocks } from "./convert";
import { BlocksStep } from "./schema";

const full = () => QuizDocument.parse(fullDocumentInput());
const stepOf = <T extends Step["type"]>(id: string) => full().steps.find((s) => s.id === id) as Extract<Step, { type: T }>;
const withConverted = (id: string, doc = full()) => QuizDocument.parse({ ...doc, steps: doc.steps.map((s) => (s.id === id ? convertToBlocks(s)!.step : s)) });

function render(step: BlocksStep, answers: Record<string, string[]> = {}, isLast = false) {
  const doc = full();
  return renderToStaticMarkup(
    createElement(BlocksView, {
      step,
      ctx: { steps: doc.steps, answers },
      dispatch: () => {},
      isFirst: false,
      isLast,
      runtime: { locale: "pt", offers: doc.offers, embedded: true, purchasesEndpoint: null, track: (async () => ({ ok: true })) as never, onLead: () => {} },
    }),
  );
}

describe("Informação em blocos", () => {
  it("imagem do R2 vira externalImage, na ordem em que a etapa desenha", () => {
    const original = {
      ...stepOf<"info">("info_1"),
      below: { imageUrl: "https://cdn.exemplo.com/depois.png", imageAlt: "Depois", text: "O que vem a seguir" },
    };
    const { step } = convertToBlocks(original)!;
    expect(BlocksStep.safeParse(step).success).toBe(true);
    expect(step.blocks.map((b) => b.type)).toEqual(["title", "text", "media", "text", "button"]);
    expect(step.blocks[2]).toMatchObject({ externalImage: { url: "https://cdn.exemplo.com/depois.png", alt: "Depois" } });
    const html = render(step);
    expect(html).toContain('src="https://cdn.exemplo.com/depois.png"');
    expect(html).toContain("Continuar");
  });

  it("externalImage só aceita https", () => {
    const bad = { id: "b_page", type: "blocks", name: "B", blocks: [{ id: "blk_1", type: "media", externalImage: { url: "http://x.com/a.png" } }] };
    expect(BlocksStep.safeParse(bad).success).toBe(false);
  });
});

describe("Prova social em blocos", () => {
  it("as fotos mantêm ids e consentimento; o texto do botão vai para o Botão", () => {
    const { step } = convertToBlocks(stepOf<"socialProof">("proof_1"))!;
    expect(step.blocks.map((b) => b.type)).toEqual(["testimonials", "button"]);
    expect(step.blocks[0]).toMatchObject({ layout: "carousel", items: [{ id: "dep_1", consentConfirmed: true }] });
    expect(step.blocks[1]).toMatchObject({ label: "Quero também" });
  });

  it("publicar exige o consentimento de cada foto também no bloco", () => {
    const doc = withConverted("proof_1");
    const noConsent = {
      ...doc,
      steps: doc.steps.map((s) =>
        s.type === "blocks" ? { ...s, blocks: s.blocks.map((b) => (b.type === "testimonials" ? { ...b, items: b.items.map((i) => ({ ...i, consentConfirmed: false })) } : b)) } : s,
      ),
    } as QuizDocument;
    expect(validateForPublish(noConsent).map((i) => i.code)).toContain("social-proof-consent");
    expect(validateForPublish(doc).map((i) => i.code)).not.toContain("social-proof-consent");
  });
});

describe("Resultado em blocos", () => {
  it("mostra a variante que casa com as respostas e fala com quem já lê o Core", () => {
    const { step } = convertToBlocks(stepOf<"result">("result_1"))!;
    expect(step.blocks.map((b) => b.type)).toEqual(["result", "button"]);
    const i = interactiveOf(step);
    expect(i?.kind === "result" && i.core.ctaLabel).toBe("Ver minha solução");
    expect(gaStepType(step)).toBe("result");
    expect(titleOf(step)).toBe("Perfil iniciante");
    expect(render(step, { q_age: ["opt_30"] })).toContain("Perfil avançado");
    expect(render(step)).toContain("Perfil iniciante");
  });

  it("duplicar a etapa dá ids novos às variantes", () => {
    const doc = withConverted("result_1");
    const { doc: next, id } = duplicateStep(doc, "result_1");
    const copy = next.steps.find((s) => s.id === id) as BlocksStep;
    const block = copy.blocks.find((b) => b.type === "result");
    expect(block?.type === "result" && block.variants[0].id).not.toBe("var_high");
  });
});

describe("VSL em blocos", () => {
  it("headline vira Título; o vídeo leva todos os campos e o botão de compra continua o cta", () => {
    const original = { ...stepOf<"vsl">("vsl_1"), headline: "Assista até o fim", subheadline: "Leva 10 minutos" };
    const { step } = convertToBlocks(original)!;
    expect(step.blocks.map((b) => b.type)).toEqual(["title", "text", "video"]);
    expect(step.blocks[0]).toMatchObject({ text: "Assista até o fim", style: { size: 24, weight: 800, align: "center" } });
    const { headline: _h, subheadline: _s, id: _id, name: _n, hidden: _hd, type: _t, video, ...core } = original;
    void [_h, _s, _id, _n, _hd, _t];
    expect(videoOf(step)).toEqual(core);
    expect(videoMediaOf(step)).toEqual(video);
    expect(offersOf(step)).toEqual(["offer_main"]);
    expect(gaStepType(step)).toBe("vsl");
  });

  it("desenha o botão de compra do vídeo e não o botão automático", () => {
    const { step } = convertToBlocks(stepOf<"vsl">("vsl_1"))!;
    const html = render(step);
    expect(html).toContain("Quero agora");
    expect(html).not.toContain(">Continuar<");
  });

  it("a regra do toast vale no bloco e o modo só VSL aceita a etapa convertida", () => {
    const { step } = convertToBlocks(stepOf<"vsl">("vsl_1"))!;
    const bad = { ...step, blocks: step.blocks.map((b) => (b.type === "video" ? { ...b, toast: { ...b.toast, enabled: true, leadSeconds: 900 } } : b)) };
    expect(BlocksStep.safeParse(bad).success).toBe(false);
    const doc = withConverted("vsl_1");
    const vslMode = { ...doc, settings: { ...doc.settings, mode: "vsl" as const } };
    expect(validateForPublish(vslMode).map((i) => i.code)).not.toContain("vsl-mode-without-vsl");
  });

  it("vídeo e resultado na mesma etapa não passam", () => {
    const video = convertToBlocks(stepOf<"vsl">("vsl_1"))!.step.blocks;
    const result = convertToBlocks(stepOf<"result">("result_1"))!.step.blocks;
    expect(BlocksStep.safeParse({ id: "b_page", type: "blocks", name: "B", blocks: [...video, ...result] }).success).toBe(false);
  });
});
