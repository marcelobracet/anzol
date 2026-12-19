import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ADDABLE_STEP_TYPES, addBlocksStep, duplicateStep } from "@/features/editor/document-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import { BlocksView } from "./blocks-view";
import { BlocksStep, type Block } from "./schema";

const full = () => QuizDocument.parse(fullDocumentInput());
const page = (blocks: unknown[]) => ({ id: "b_page", type: "blocks", name: "B", hidden: false, blocks });
const card = (id: string) => ({ id, type: "card", icon: "check", title: `Card ${id}` });
const columns = (over: Record<string, unknown> = {}) => ({ id: "blk_cols", type: "columns", ratio: "1:2", gap: 12, columns: [[card("blk_a")], [card("blk_b")]], ...over });

function render(blocks: unknown[], isLast = false) {
  const doc = full();
  const step = BlocksStep.parse(page(blocks));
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

describe("Colunas", () => {
  it("ficam lado a lado na proporção, sem rolagem para o lado", () => {
    const html = render([columns()]);
    expect(html).toContain("grid-template-columns:minmax(0,1fr) minmax(0,2fr)");
    expect(html).toContain("Card blk_a");
    expect(html).toContain("Card blk_b");
  });

  it("não aceitam interativo, botão nem outra coluna", () => {
    const options = { id: "blk_o", type: "options", selection: { mode: "single" }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }] };
    expect(BlocksStep.safeParse(page([columns({ columns: [[options], [card("blk_b")]] })])).success).toBe(false);
    expect(BlocksStep.safeParse(page([columns({ columns: [[{ id: "blk_x", type: "button", action: { type: "advance" } }], []] })])).success).toBe(false);
    expect(BlocksStep.safeParse(page([columns({ columns: [[columns({ id: "blk_in" })], []] })])).success).toBe(false);
  });

  it("o limite de 30 conta os blocos de dentro", () => {
    const many = Array.from({ length: 6 }, (_, i) => card(`blk_c${i}`));
    const four = Array.from({ length: 4 }, (_, i) => columns({ id: `blk_k${i}`, columns: [many.map((c) => ({ ...c, id: `${c.id}_${i}a` })), many.map((c) => ({ ...c, id: `${c.id}_${i}b` }))] }));
    expect(BlocksStep.safeParse(page(four)).success).toBe(false);
    expect(BlocksStep.safeParse(page(four.slice(0, 2))).success).toBe(true);
  });

  it("depoimento sem consentimento dentro de uma coluna falha ao publicar", () => {
    const photo = { id: "dep_x", image: { kind: "image", publicId: "anzol/x", width: 600, height: 900 }, consentConfirmed: false };
    const doc = full();
    const steps = [...doc.steps.slice(0, -1), page([columns({ columns: [[{ id: "blk_t", type: "testimonials", layout: "stack", items: [photo] }], [card("blk_b")]] })]), doc.steps.at(-1)];
    const issues = validateForPublish(QuizDocument.parse({ ...doc, steps }));
    expect(issues.map((i) => i.code)).toContain("social-proof-consent");
  });

  it("duplicar a etapa dá ids novos também dentro das colunas", () => {
    const doc = QuizDocument.parse({ ...full(), steps: [...full().steps, page([columns()])] });
    const { doc: next, id } = duplicateStep(doc, "b_page");
    const copy = next.steps.find((s) => s.id === id) as BlocksStep;
    const inner = (copy.blocks[0] as Extract<Block, { type: "columns" }>).columns.flat().map((b) => b.id);
    expect(inner).not.toContain("blk_a");
    expect(inner).not.toContain("blk_b");
  });
});

describe("Espaço, Divisor e Selo nos cantos", () => {
  it("espaço tem a altura e o divisor desenha a linha", () => {
    const html = render([{ id: "blk_s", type: "spacer", height: 40 }, { id: "blk_d", type: "divider", line: "dashed", thickness: 2 }]);
    expect(html).toContain("height:40px");
    expect(html).toContain("border-top:2px dashed currentColor");
  });

  it("selo no canto fica preso à tela, sem toque, e sobe acima do botão preso", () => {
    const options = { id: "blk_o", type: "options", selection: { mode: "multi" }, options: [{ id: "opt_a", label: "A" }, { id: "opt_b", label: "B" }] };
    const html = render([{ id: "blk_badge", type: "badge", text: "Oferta", placement: "bottom-right" }, options]);
    expect(html).toContain("pointer-events-none fixed inset-0");
    expect(html).toContain("bottom:calc(6.5rem + env(safe-area-inset-bottom))");
  });

  it("sem selo nos cantos, nada novo no HTML", () => {
    expect(render([{ id: "blk_badge", type: "badge", text: "Oferta" }])).not.toContain("fixed inset-0");
  });
});

describe("Menu Nova etapa", () => {
  it("todo tipo nasce como etapa de blocos válida", () => {
    const doc = full();
    for (const type of ADDABLE_STEP_TYPES) {
      const added = addBlocksStep(doc, type)!;
      const step = added.doc.steps.find((s) => s.id === added.id)!;
      expect(step.type, type).toBe("blocks");
      expect(QuizDocument.safeParse(added.doc).success, type).toBe(true);
    }
  });
});
