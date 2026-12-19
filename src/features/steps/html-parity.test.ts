import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { QuizDocument } from "@/features/quiz/document/schema";
import { demoDocument, demoVslOnlyDocument } from "@/features/runtime/demo-document";
import { StepView } from "./registry";

// HTML de cada etapa dos documentos que existem hoje. O golden em __golden__/html foi gerado com o código
// de ANTES dos blocos interativos (main de 18/12/2026): documento sem campo novo desenha igual.
// Etapa de blocos com todos os blocos e estilos que já existiam antes desta demanda.
function blocksDocument() {
  const doc = fullDocumentInput() as { steps: unknown[] };
  const question = { id: "q_skin", type: "question", name: "Pele", title: "Como é sua pele?", selection: { mode: "single" }, options: [{ id: "o_oily", label: "Oleosa" }, { id: "o_dry", label: "Seca" }] };
  const blocks = {
    id: "b_page",
    type: "blocks",
    name: "Blocos",
    ctaLabel: "Quero meu plano",
    blocks: [
      { id: "blk_1", type: "title", text: "Seu ==plano==", style: { preset: "titulo", color: "#112233", align: "center", spaceBelow: 8 }, variants: [{ stepId: "q_skin", optionId: "o_dry", text: "Pele seca" }] },
      { id: "blk_2", type: "text", body: "Texto **forte**", style: { size: 18, lineHeight: 1.5, font: "lora" } },
      { id: "blk_3", type: "card", icon: "heart", title: "Dica", body: "Beba água" },
      { id: "blk_4", type: "answerCard", questionId: "q_skin", byOption: [{ optionId: "o_oily", title: "Oleosa" }], fallback: { title: "Sua pele" } },
      { id: "blk_5", type: "quote", text: "Amei", author: "Ana" },
      { id: "blk_6", type: "timeline", items: ["Semana 1", "Semana 2"] },
      { id: "blk_7", type: "media", caption: "Sem imagem" },
      { id: "blk_8", type: "voiceNote", voiceNote: { senderName: "Equipe", senderColor: "#1f9d55", ambience: { kind: "none", volume: 20 } } },
    ],
  };
  return { ...doc, steps: [question, blocks, ...doc.steps] };
}

const docs = {
  blocos: () => blocksDocument(),
  full: () => fullDocumentInput(),
  diagnostico: () => demoDocument(),
  vsl: () => demoVslOnlyDocument(),
};

const noop = () => {};

function html(input: unknown): string {
  const doc = QuizDocument.parse(input);
  return doc.steps
    .map((step, index) => {
      const markup = renderToStaticMarkup(
        createElement(StepView, {
          step,
          ctx: { steps: doc.steps, answers: {} },
          dispatch: noop,
          isFirst: index === 0,
          isLast: index === doc.steps.length - 1,
          runtime: { locale: "pt", offers: doc.offers, embedded: true, purchasesEndpoint: null, track: (async () => undefined) as never, onLead: noop },
        }),
      );
      return `<!-- ${step.type} ${step.id} -->\n${markup}\n`;
    })
    .join("\n");
}

describe("documentos existentes desenham o mesmo HTML", () => {
  for (const [name, make] of Object.entries(docs)) {
    it(`${name}: HTML de todas as etapas igual ao golden`, async () => {
      await expect(html(make())).toMatchFileSnapshot(`./__golden__/html/${name}.html`);
    });
  }
});
