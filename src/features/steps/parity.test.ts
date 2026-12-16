import { describe, expect, it } from "vitest";
import { responsesCsv } from "@/features/dashboard/csv";
import { answerLabels, buildAnswerReport } from "@/features/dashboard/engagement";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { validateForPublish } from "@/features/quiz/document/publish-rules";
import { QuizDocument } from "@/features/quiz/document/schema";
import { demoDocument, demoVslOnlyDocument } from "@/features/runtime/demo-document";
import { canAdvance, playableSteps, reduce, scoreOf, tagCounts } from "@/features/runtime/engine";
import { stepBackgroundStyle } from "@/features/runtime/page-style";

// Documentos que existem hoje (fixture completa e modelos prontos). O golden em __golden__ foi gerado
// ANTES da refatoração dos *Core: se o resultado mudar, o comportamento mudou.
const docs = {
  full: () => fullDocumentInput(),
  diagnostico: () => demoDocument(),
  vsl: () => demoVslOnlyDocument(),
};
const NOW = new Date("2026-12-01T00:00:00Z");

// A ordem das chaves não é comportamento: compara só o conteúdo.
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, sortKeys(v)]));
  }
  return value;
}

function report(input: unknown) {
  const doc = QuizDocument.parse(input);
  const steps = playableSteps(doc);
  // Responde a primeira opção de cada pergunta e anda o quiz inteiro pela engine.
  let state = { index: 0, answers: {} as Record<string, readonly string[]> };
  const advanceable: boolean[] = [];
  for (const step of steps) {
    const first = "options" in step ? step.options[0]?.id : undefined;
    if (first) state = reduce(state, { type: "select", stepId: step.id, optionId: first }, steps, { allowBack: true });
    advanceable.push(canAdvance(step, state.answers));
    state = reduce(state, { type: "next" }, steps, { allowBack: true });
  }
  const answers = Object.fromEntries(Object.entries(state.answers).map(([k, v]) => [k, [...v]]));
  const row = { sessionId: "s", startedAt: null, lastAt: "2026-12-01T00:00:00Z", stepsViewed: steps.length, answers, lead: null, utm: {} };
  return {
    parsed: doc,
    playable: steps.map((s) => s.id),
    publishIssues: validateForPublish(doc, NOW),
    engine: { index: state.index, answers, advanceable, score: scoreOf(steps, state.answers), tags: tagCounts(steps, state.answers) },
    csv: responsesCsv(doc.steps, [row]),
    labels: answerLabels(doc.steps, answers),
    answerReport: buildAnswerReport(doc.steps, [], {}),
    backgrounds: doc.steps.map((s) => stepBackgroundStyle(s)),
  };
}

describe("refatoração dos *Core: os documentos existentes dão o mesmo resultado", () => {
  for (const [name, make] of Object.entries(docs)) {
    it(`${name}: parse, engine, regras de publicação, CSV e Respostas iguais ao golden`, async () => {
      const json = JSON.stringify(sortKeys(report(make())), null, 2) + "\n";
      await expect(json).toMatchFileSnapshot(`./__golden__/${name}.json`);
    });
  }

  it("no modo só VSL a engine joga só o VSL", () => {
    const doc = QuizDocument.parse(demoVslOnlyDocument());
    expect(playableSteps(doc).map((s) => s.type)).toEqual(["vsl"]);
  });
});
