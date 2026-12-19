import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { applyStyleToAll, countBlocks } from "@/features/editor/document-ops";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import type { Step } from "../schema";
import { BlocksView } from "./blocks-view";
import { isVisible, showsAutoButton } from "./rules";
import { Block, BlocksStep } from "./schema";
import { blockStyleCss, resolveStyle } from "./style";

const question = {
  id: "q_skin",
  type: "question",
  name: "Pele",
  title: "Como é sua pele?",
  selection: { mode: "single" },
  options: [
    { id: "o_oily", label: "Oleosa" },
    { id: "o_dry", label: "Seca" },
  ],
};

const blocksStep = (blocks: unknown[], extra: Record<string, unknown> = {}) => BlocksStep.parse({ id: "b_page", type: "blocks", name: "Blocos", blocks, ...extra });

function render(step: ReturnType<typeof blocksStep>, opts: { answers?: Record<string, string[]>; isLast?: boolean; blockStyles?: Record<string, unknown> } = {}) {
  return renderToStaticMarkup(
    createElement(BlocksView, {
      step,
      ctx: { steps: [question as unknown as Step], answers: opts.answers ?? {} },
      dispatch: () => {},
      isFirst: false,
      isLast: opts.isLast ?? false,
      runtime: { locale: "pt", offers: [], embedded: true, purchasesEndpoint: null, track: (async () => undefined) as never, onLead: () => {}, blockStyles: opts.blockStyles as never },
    }),
  );
}

describe("schema dos blocos", () => {
  it("etapa sem texto do botão é válida (o automático diz Continuar)", () => {
    expect(BlocksStep.safeParse({ id: "b_page", type: "blocks", name: "x", blocks: [] }).success).toBe(true);
  });

  it("estilo antigo de título continua válido e o novo amplia", () => {
    expect(Block.safeParse({ id: "blk_1", type: "title", text: "Oi", style: { preset: "titulo", align: "center" } }).success).toBe(true);
    expect(Block.safeParse({ id: "blk_1", type: "title", text: "Oi", style: { background: "#FFEEDD", radius: 12, shadow: "md", position: { mode: "rodape" } } }).success).toBe(true);
  });

  it("mídia não aceita cantos nem posição no style (ficam na raiz)", () => {
    const parsed = Block.parse({ id: "blk_1", type: "media", style: { radius: 8, position: { mode: "rodape" }, color: "#111111" } });
    expect(parsed.type === "media" && parsed.style).toEqual({ color: "#111111" });
  });

  it("selo sem texto e sem imagem é válido e não aparece", () => {
    const step = blocksStep([{ id: "blk_1", type: "badge" }]);
    expect(render(step)).not.toContain("rounded-full border");
  });

  it("regra por resposta precisa de ao menos uma opção", () => {
    expect(Block.safeParse({ id: "blk_1", type: "text", body: "x", rules: { when: { stepId: "q_skin", optionIds: [] } } }).success).toBe(false);
  });
});

describe("estilo: tema, tipo, bloco", () => {
  it("o bloco vence o tipo, campo a campo", () => {
    const styles = { button: { background: "#00AA00", radius: 4 } };
    expect(resolveStyle(styles, { type: "button", style: { background: "#0000FF" } })).toEqual({ background: "#0000FF", radius: 4 });
    expect(resolveStyle(styles, { type: "button" })).toEqual({ background: "#00AA00", radius: 4 });
  });

  it("cor 'tema' no bloco vence a cor do tipo", () => {
    expect(resolveStyle({ text: { color: "#FF0000" } }, { type: "text", style: { color: "tema" } })?.color).toBe("tema");
    expect(blockStyleCss({ color: "tema" })).toBeUndefined();
  });

  it("estilo pronto do bloco vence o tamanho do tipo", () => {
    expect(resolveStyle({ text: { size: 20 } }, { type: "text", style: { preset: "legenda" } })?.size).toBe(13);
  });

  it("o tipo não leva posição livre", () => {
    expect(resolveStyle({ media: { position: { mode: "fixa", x: 1, y: 1, rotate: 0, z: 1, sticky: false }, padding: 4 } }, { type: "media" })).toEqual({ padding: 4 });
  });

  it("sem estilo nenhum, nada muda", () => {
    expect(resolveStyle(undefined, { type: "title" })).toBeUndefined();
  });
});

describe("regras de exibição", () => {
  const rule = { rules: { when: { stepId: "q_skin", optionIds: ["o_dry"] } } };
  it("por resposta: aparece só para quem marcou a opção", () => {
    expect(isVisible(rule, { q_skin: ["o_dry"] }, 0)).toBe(true);
    expect(isVisible(rule, { q_skin: ["o_oily"] }, 0)).toBe(false);
    expect(isVisible(rule, {}, 0)).toBe(false);
  });

  it("por tempo e por resposta juntos: precisa das duas", () => {
    const both = { rules: { ...rule.rules, delaySec: 5 } };
    expect(isVisible(both, { q_skin: ["o_dry"] }, 4)).toBe(false);
    expect(isVisible(both, { q_skin: ["o_dry"] }, 5)).toBe(true);
  });

  it("bloco escondido não deixa espaço", () => {
    const step = blocksStep([{ id: "blk_1", type: "text", body: "Só pele seca", ...rule }]);
    expect(render(step, { answers: { q_skin: ["o_oily"] } })).not.toContain("Só pele seca");
    expect(render(step, { answers: { q_skin: ["o_dry"] } })).toContain("Só pele seca");
  });
});

describe("botão", () => {
  it("com bloco Botão que avança, o automático não aparece", () => {
    const step = blocksStep([{ id: "blk_1", type: "button", label: "Bora", action: { type: "advance" } }], { ctaLabel: "Automático" });
    const html = render(step);
    expect(html).toContain("Bora");
    expect(html).not.toContain("Automático");
  });

  it("sem texto, o botão automático diz Continuar", () => {
    expect(render(blocksStep([]))).toContain("Continuar");
  });

  it("se a regra esconde todos os botões que avançam, o automático volta", () => {
    const blocks = [{ id: "blk_1", type: "button", label: "Bora", action: { type: "advance" }, rules: { when: { stepId: "q_skin", optionIds: ["o_dry"] } } }];
    const parsed = blocksStep(blocks);
    expect(showsAutoButton(parsed.blocks, {})).toBe(true);
    expect(showsAutoButton(parsed.blocks, { q_skin: ["o_dry"] })).toBe(false);
    // Esperar o tempo não conta como sumir.
    expect(showsAutoButton(blocksStep([{ ...blocks[0], rules: { delaySec: 10 } }]).blocks, {})).toBe(false);
  });

  it("na última etapa, o que avança some e o de checkout fica", () => {
    const step = blocksStep([
      { id: "blk_1", type: "button", label: "Próxima", action: { type: "advance" } },
      { id: "blk_2", type: "button", label: "Comprar", action: { type: "checkout", offerId: "off_1" } },
    ]);
    const html = render(step, { isLast: true });
    expect(html).toContain("Comprar");
    expect(html).not.toContain("Próxima");
  });

  it("botão preso embaixo vai para o rodapé, com o estilo do tipo", () => {
    const step = blocksStep([{ id: "blk_1", type: "button", label: "Bora", action: { type: "advance" }, style: { position: { mode: "rodape" } } }]);
    const html = render(step, { blockStyles: { button: { background: "#00AA00" } } });
    expect(html).toContain("sticky bottom-0");
    expect(html).toContain("--q-btn-bg:#00AA00");
  });
});

describe("usar em todos deste tipo", () => {
  it("grava no tema e tira o estilo próprio, mas a posição livre fica", () => {
    const base = fullDocumentInput() as { steps: unknown[]; offers?: unknown[] };
    const doc = QuizDocument.parse({
      ...base,
      steps: [
        ...base.steps,
        {
          id: "b_page",
          type: "blocks",
          name: "Blocos",
          blocks: [
            { id: "blk_1", type: "title", text: "A", style: { color: "#FF0000" } },
            { id: "blk_2", type: "title", text: "B", style: { position: { mode: "fixa", x: 1, y: 2 } } },
          ],
        },
      ],
    });
    expect(countBlocks(doc, "title")).toBe(2);
    const next = applyStyleToAll(doc, "title", { color: "#00FF00" });
    expect(next.theme.blockStyles?.title).toEqual({ color: "#00FF00" });
    const step = next.steps.find((s) => s.id === "b_page");
    expect(step?.type === "blocks" && step.blocks.map((b) => ("style" in b ? b.style : undefined))).toEqual([undefined, { position: { mode: "fixa", x: 1, y: 2, rotate: 0, z: 1, sticky: false } }]);
  });
});

describe("publicação", () => {
  const withRule = (stepId: string, ruleOn: "before" | "after") => {
    const base = fullDocumentInput() as { steps: unknown[] };
    const blocks = { id: "b_page", type: "blocks", name: "Blocos", blocks: [{ id: "blk_1", type: "text", body: "x", rules: { when: { stepId, optionIds: ["o_dry"] } } }] };
    const steps = ruleOn === "before" ? [question, blocks, ...base.steps] : [blocks, question, ...base.steps];
    return QuizDocument.parse({ ...base, steps });
  };

  it("regra que aponta para pergunta anterior passa", () => {
    expect(validateForPublish(withRule("q_skin", "before")).map((i) => i.code)).not.toContain("block-rule-invalid");
  });

  it("regra que aponta para pergunta posterior ou inexistente falha com block-rule-invalid", () => {
    expect(validateForPublish(withRule("q_skin", "after")).map((i) => i.code)).toContain("block-rule-invalid");
    expect(validateForPublish(withRule("q_nope", "before")).map((i) => i.code)).toContain("block-rule-invalid");
  });

  it("botão de checkout com oferta que não existe é erro de schema", () => {
    const base = fullDocumentInput() as { steps: unknown[] };
    const r = QuizDocument.safeParse({ ...base, steps: [...base.steps, { id: "b_page", type: "blocks", name: "B", blocks: [{ id: "blk_1", type: "button", action: { type: "checkout", offerId: "off_nope" } }] }] });
    expect(r.success).toBe(false);
  });
});
