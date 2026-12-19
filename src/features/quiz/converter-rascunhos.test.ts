import { describe, expect, it, vi } from "vitest";
import { fullDocumentInput } from "./document/fixtures";
import { QuizDocument } from "./document/schema";
import { AUTOR_SCRIPT, converterRascunhos, type RascunhosDeps } from "./converter-rascunhos";
import type { QuizRecord } from "./types";

const antigo = () => QuizDocument.parse(fullDocumentInput());
const record = (id: string, draftDocument: QuizDocument) => ({ id, name: id, draftDocument, draftRevision: 7 }) as unknown as QuizRecord;

function deps(quizzes: QuizRecord[], save: RascunhosDeps["saveDraft"] = vi.fn(async (id, doc) => ({ success: true as const, data: record(id, doc as QuizDocument) }))) {
  return { list: async () => quizzes.map((q) => ({ id: q.id, name: q.name })), findById: async (id: string) => quizzes.find((q) => q.id === id) ?? null, saveDraft: save };
}

describe("converterRascunhos", () => {
  it("sem --aplicar só diz o que faria e não grava", async () => {
    const d = deps([record("q_old", antigo())]);
    const linhas = await converterRascunhos(d, { aplicar: false });
    expect(linhas).toEqual([{ quizId: "q_old", nome: "q_old", etapas: antigo().steps.length, situacao: "seria_convertido" }]);
    expect(d.saveDraft).not.toHaveBeenCalled();
  });

  it("com --aplicar grava tudo em blocos, com a revisão esperada e no histórico; rodar de novo não muda nada", async () => {
    const d = deps([record("q_old", antigo())]);
    await converterRascunhos(d, { aplicar: true });
    const [id, doc, revisao, meta] = vi.mocked(d.saveDraft).mock.calls[0];
    expect([id, revisao, meta?.autor]).toEqual(["q_old", 7, AUTOR_SCRIPT]);
    const salvo = doc as QuizDocument;
    expect(salvo.steps.every((s) => s.type === "blocks")).toBe(true);
    expect(salvo.steps.map((s) => s.id)).toEqual(antigo().steps.map((s) => s.id));
    const segunda = await converterRascunhos(deps([record("q_old", salvo)]), { aplicar: true });
    expect(segunda[0].situacao).toBe("ja_em_blocos");
  });

  it("conflito de revisão não para os outros quizzes", async () => {
    const save = vi.fn(async (id: string, doc: unknown) =>
      id === "q_a" ? { success: false as const, error: "O rascunho foi alterado por outra pessoa. Recarregue." } : { success: true as const, data: record(id, doc as QuizDocument) },
    );
    const linhas = await converterRascunhos(deps([record("q_a", antigo()), record("q_b", antigo())], save), { aplicar: true });
    expect(linhas.map((l) => l.situacao)).toEqual(["conflito", "convertido"]);
  });
});
