import { describe, expect, it } from "vitest";
import { responsesCsv } from "@/features/dashboard/csv";
import { answerLabels, buildAnswerReport } from "@/features/dashboard/engagement";
import { duplicateStep } from "@/features/editor/document-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import { canAdvance, playableSteps, reduce, scoreOf } from "@/features/runtime/engine";
import { interpolate } from "@/features/runtime/interpolate";
import { gaStepType, interactiveOf, optionsOf, titleOf } from "../interactive";
import { QuestionStep } from "../question/schema";
import { convertToBlocks } from "./convert";
import { BlocksStep } from "./schema";

const question = (over: Record<string, unknown> = {}) =>
  QuestionStep.parse({
    id: "q_skin",
    type: "question",
    name: "Pele",
    badge: "TESTE GRATUITO",
    title: "Como é sua ==pele==?",
    subtitle: "Escolha **uma**",
    media: { kind: "image", publicId: "anzol/x", width: 600, height: 400 },
    mediaCaption: "Foto",
    prompt: "Você tem:",
    footnote: "Leva 1 min",
    optionStyle: "filled",
    selection: { mode: "single", autoAdvance: false },
    layout: "grid",
    options: [
      { id: "o_oily", label: "Oleosa", emoji: "💧", score: 1, tags: ["oil"] },
      { id: "o_dry", label: "Seca", score: 2 },
    ],
    hidden: false,
    background: { color: "#FFEEDD", imageOverlay: 30 },
    ...over,
  });

const docWith = (steps: unknown[]) => {
  const base = fullDocumentInput() as { steps: unknown[] };
  return QuizDocument.parse({ ...base, steps: [...steps, ...base.steps] });
};

describe("bloco Opções", () => {
  it("só um interativo por etapa", () => {
    const options = { type: "options", selection: { mode: "single" }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }] };
    const step = { id: "b_page", type: "blocks", name: "B", blocks: [{ id: "blk_1", ...options }, { id: "blk_2", ...options }] };
    const r = BlocksStep.safeParse(step);
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain("Só um bloco interativo por etapa");
  });

  it("layout de data exige caixas e escolha única", () => {
    const step = { id: "b_page", type: "blocks", name: "B", blocks: [{ id: "blk_1", type: "options", layout: "date", selection: { mode: "single" }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }] }] };
    expect(BlocksStep.safeParse(step).success).toBe(false);
  });

  it("interactiveOf lê o bloco e preenche o texto do botão no Core", () => {
    const step = BlocksStep.parse({
      id: "b_page",
      type: "blocks",
      name: "B",
      blocks: [
        { id: "blk_1", type: "options", selection: { mode: "multi", min: 2 }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }, { id: "opt_c", label: "C" }] },
        { id: "blk_2", type: "button", label: "Seguir", action: { type: "advance" } },
      ],
    });
    const i = interactiveOf(step);
    expect(i?.kind).toBe("options");
    expect(i?.kind === "options" && i.core.selection).toEqual({ mode: "multi", min: 2, ctaLabel: "Seguir" });
    // Múltipla com mínimo 2: 1 marcada não avança, 2 avançam.
    const steps = [step];
    let state = reduce({ index: 0, answers: {} }, { type: "select", stepId: "b_page", optionId: "opt_a" }, steps, { allowBack: true });
    expect(canAdvance(step, state.answers)).toBe(false);
    state = reduce(state, { type: "select", stepId: "b_page", optionId: "opt_b" }, steps, { allowBack: true });
    expect(canAdvance(step, state.answers)).toBe(true);
  });
});

describe("Converter em Blocos: Pergunta", () => {
  it("todos os campos aparecem e a etapa é válida", () => {
    const original = question();
    const { step, notes } = convertToBlocks(original)!;
    expect(BlocksStep.safeParse(step).success).toBe(true);
    expect(notes).toEqual([]);
    expect(step).toMatchObject({ id: "q_skin", name: "Pele", hidden: false, background: original.background, type: "blocks" });
    expect(step.blocks.map((b) => b.type)).toEqual(["badge", "title", "text", "media", "options", "button"]);
    const [badge, title, text, media, options, button] = step.blocks;
    expect(badge).toMatchObject({ text: "TESTE GRATUITO", placement: "flow" });
    expect(title).toMatchObject({ text: "Como é sua ==pele==?", style: { size: 30, weight: 800, align: "center" } });
    expect(text).toMatchObject({ body: "Escolha **uma**", style: { size: 18, lineHeight: 1.5, align: "center" } });
    expect(media).toMatchObject({ media: original.media, caption: "Foto", align: "center", style: { align: "center" } });
    expect(options).toMatchObject({ prompt: "Você tem:", footnote: "Leva 1 min", optionStyle: "filled", layout: "grid", options: original.options, selection: { mode: "single", autoAdvance: false } });
    // Escolha única sem avanço automático ganha um botão sem texto ("Continuar"), preso embaixo.
    expect(button).toMatchObject({ action: { type: "advance" }, style: { position: { mode: "rodape" } } });
    expect("label" in button && button.label).toBeFalsy();
  });

  it("múltipla escolha: o texto do botão vai para o bloco Botão", () => {
    const { step } = convertToBlocks(question({ badge: undefined, selection: { mode: "multi", min: 1, max: 2, ctaLabel: "Pronto" } }))!;
    expect(step.blocks.at(-2)).toMatchObject({ type: "options", selection: { mode: "multi", min: 1, max: 2 } });
    expect(step.blocks.at(-1)).toMatchObject({ type: "button", label: "Pronto" });
    expect(step.blocks[0]).toMatchObject({ type: "title", text: "Como é sua ==pele==?" });
    expect("style" in step.blocks[0] && step.blocks[0].style).toBeFalsy();
  });

  it("toque único que avança sozinho não ganha botão", () => {
    const { step } = convertToBlocks(question({ selection: { mode: "single", autoAdvance: true } }))!;
    expect(step.blocks.some((b) => b.type === "button")).toBe(false);
  });

  it("etapa de Blocos volta igual e a entrada não muda", () => {
    const original = question();
    const copy = structuredClone(original);
    const { step } = convertToBlocks(original)!;
    expect(original).toEqual(copy);
    expect(convertToBlocks(step)!.step).toBe(step);
  });

  it("histórico soma: mesma pergunta antes e depois, mesma coluna e mesmo relatório", () => {
    const before = docWith([question()]);
    const after = docWith([convertToBlocks(question())!.step]);
    expect(optionsOf(after.steps[0])?.options).toEqual(optionsOf(before.steps[0])?.options);
    const answers = { q_skin: ["o_dry"] };
    // Mesma pergunta e mesmas respostas; o título da etapa convertida sai sem as marcas ==.
    const strip = (rows: ReturnType<typeof answerLabels>) => rows.map(({ stepId, labels }) => ({ stepId, labels }));
    expect(strip(answerLabels(after.steps, answers))).toEqual(strip(answerLabels(before.steps, answers)));
    const row = { sessionId: "s", startedAt: null, lastAt: "2026-12-01T00:00:00Z", stepsViewed: 1, answers, lead: null, utm: {} };
    // O cabeçalho vem do título (sem as marcas ==) e a célula é a mesma.
    expect(responsesCsv(after.steps, [row]).split("\n")[1]).toBe(responsesCsv(before.steps, [row]).split("\n")[1]);
    expect(buildAnswerReport(after.steps, [], {}).map((r) => r.stepId)).toEqual(buildAnswerReport(before.steps, [], {}).map((r) => r.stepId));
    expect(scoreOf(playableSteps(after), answers)).toBe(scoreOf(playableSteps(before), answers));
  });

  it("{{answer.<stepId>}} continua mostrando a resposta", () => {
    const after = docWith([convertToBlocks(question())!.step]);
    expect(interpolate("Pele {{answer.q_skin}}", { steps: after.steps, answers: { q_skin: ["o_oily"] } })).toBe("Pele Oleosa");
  });

  it("GA4 recebe step_type question da etapa convertida", () => {
    const { step } = convertToBlocks(question())!;
    expect(gaStepType(step)).toBe("question");
    expect(gaStepType(BlocksStep.parse({ id: "b_page", type: "blocks", name: "B", blocks: [] }))).toBe("blocks");
    expect(titleOf(step)).toBe("Como é sua pele?");
  });

  it("duplicar dá ids novos aos blocos e às opções", () => {
    const doc = docWith([convertToBlocks(question())!.step]);
    const { doc: next, id } = duplicateStep(doc, "q_skin");
    const copy = next.steps.find((s) => s.id === id)!;
    const ids = (s: typeof copy) => (s.type === "blocks" ? s.blocks.flatMap((b) => [b.id, ...(b.type === "options" ? b.options.map((o) => o.id) : [])]) : []);
    expect(ids(copy).some((x) => ids(doc.steps[0]).includes(x))).toBe(false);
  });
});

describe("publicação com Opções em bloco", () => {
  it("última etapa com Opções e sem checkout falha com invalid-final-step", () => {
    const base = fullDocumentInput() as { steps: unknown[] };
    const doc = QuizDocument.parse({ ...base, steps: [...base.steps, convertToBlocks(question({ id: "q_last" }))!.step] });
    expect(validateForPublish(doc).map((i) => i.code)).toContain("invalid-final-step");
  });
});

describe("Opções na página", () => {
  const render = async (step: ReturnType<typeof BlocksStep.parse>) => {
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { BlocksView } = await import("./blocks-view");
    return renderToStaticMarkup(
      createElement(BlocksView, {
        step,
        ctx: { steps: [step], answers: {} },
        dispatch: () => {},
        isFirst: true,
        isLast: false,
        runtime: { locale: "pt", offers: [], embedded: true, purchasesEndpoint: null, track: (async () => undefined) as never, onLead: () => {} },
      }),
    );
  };

  it("toque único que avança sozinho: opções sem botão automático", async () => {
    const { step } = convertToBlocks(question({ selection: { mode: "single", autoAdvance: true } }))!;
    const html = await render(step);
    expect(html).toContain('role="radio"');
    expect(html).toContain("Oleosa");
    expect(html).not.toContain("Continuar");
  });

  it("múltipla: botão desativado até a escolha", async () => {
    const { step } = convertToBlocks(question({ selection: { mode: "multi", min: 1, ctaLabel: "Pronto" } }))!;
    const html = await render(step);
    expect(html).toContain('role="checkbox"');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Pronto<\/button>/);
  });
});
