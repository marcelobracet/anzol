import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { QuizDocument } from "@/features/quiz/document/schema";
import { QuizPlayer } from "./components/quiz-player";
import { demoDocument, demoVslOnlyDocument } from "./demo-document";

// HTML do player (topo, barra e etapa) em cada etapa dos documentos de hoje. Golden gerado na main de 18/12/2026,
// antes dos blocos interativos: sem `settings.top` e sem `preload`, o topo é o de sempre.
const docs = { full: () => fullDocumentInput(), diagnostico: () => demoDocument(), vsl: () => demoVslOnlyDocument() };

function html(input: unknown): string {
  const doc = QuizDocument.parse(input);
  return doc.steps
    .filter((s) => !s.hidden)
    .map((step) => `<!-- ${step.id} -->\n${renderToStaticMarkup(createElement(QuizPlayer, { document: doc, locale: "pt", initialStepId: step.id, embedded: true }))}\n`)
    .join("\n");
}

describe("player sem topo novo desenha o mesmo HTML", () => {
  for (const [name, make] of Object.entries(docs)) {
    it(`${name}: igual ao golden`, async () => {
      await expect(html(make())).toMatchFileSnapshot(`./__golden__/player-${name}.html`);
    });
  }
});
