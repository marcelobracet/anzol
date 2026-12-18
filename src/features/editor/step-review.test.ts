import { describe, expect, it } from "vitest";
import { fullDocumentInput } from "@/features/quiz/document/fixtures";
import { QuizDocument } from "@/features/quiz/document/schema";
import { duplicateStep, reviewSummary, setStepReview } from "./document-ops";

const doc = () => QuizDocument.parse(fullDocumentInput());

describe("estado da etapa (tudo certo / precisa de atenção)", () => {
  it("é opcional: documento sem marca continua igual", () => {
    const parsed = doc();
    expect(parsed.steps.every((s) => s.review === undefined)).toBe(true);
  });

  it("marca, conta e tira", () => {
    const d = doc();
    const [a, b] = d.steps;
    let next = setStepReview(d, a.id, { state: "attention", note: "trocar a foto" });
    next = setStepReview(next, b.id, { state: "ok" });
    expect(QuizDocument.safeParse(next).success).toBe(true);
    expect(reviewSummary(next.steps)).toEqual({ ok: 1, attention: 1, none: d.steps.length - 2 });
    expect(setStepReview(next, a.id, undefined).steps[0].review).toBeUndefined();
  });

  it("nota vazia ou longa demais não vale", () => {
    const d = doc();
    expect(QuizDocument.safeParse(setStepReview(d, d.steps[0].id, { state: "attention", note: "" })).success).toBe(false);
    expect(QuizDocument.safeParse(setStepReview(d, d.steps[0].id, { state: "attention", note: "x".repeat(201) })).success).toBe(false);
  });

  it("a cópia de uma etapa começa sem marca", () => {
    const d = setStepReview(doc(), doc().steps[0].id, { state: "ok" });
    const { doc: next, id } = duplicateStep(d, d.steps[0].id);
    expect(next.steps.find((s) => s.id === id)?.review).toBeUndefined();
  });
});
