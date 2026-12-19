import { convertAllToBlocks } from "@/features/editor/document-ops";
import type { SaveMeta } from "@/features/propostas/types";
import type { QuizRecord, QuizSummary, Result } from "./types";

// O que o script precisa do serviço de quizzes (o mesmo salvar do Studio e do MCP, com histórico).
export type RascunhosDeps = {
  list(): Promise<Pick<QuizSummary, "id" | "name">[]>;
  findById(id: string): Promise<QuizRecord | null>;
  saveDraft(id: string, document: unknown, expectedRevision: number, meta?: SaveMeta): Promise<Result<QuizRecord>>;
};

export type LinhaConversao = {
  quizId: string;
  nome: string;
  etapas: number; // quantas etapas de tipo antigo viraram blocos
  situacao: "ja_em_blocos" | "convertido" | "seria_convertido" | "conflito" | "erro";
  detalhe?: string;
};

export const AUTOR_SCRIPT = "script:tudo-em-blocos";

/**
 * Tudo em blocos no banco: converte as etapas de tipo antigo do RASCUNHO de cada quiz (mesmo stepId e ids
 * das opções). Versões publicadas não são tocadas: o que está no ar só muda quando alguém publicar de novo.
 * Sem `aplicar`, só diz o que faria. Cada gravação passa pelo `saveDraft` do serviço, com revisão esperada
 * (quem estiver editando ao mesmo tempo não perde nada: vira "conflito" e fica para a próxima rodada) e
 * entra no histórico do rascunho, de onde dá para desfazer pelo Studio.
 */
export async function converterRascunhos(deps: RascunhosDeps, opcoes: { aplicar: boolean; autor?: string }): Promise<LinhaConversao[]> {
  const linhas: LinhaConversao[] = [];
  for (const resumo of await deps.list()) {
    const base = { quizId: resumo.id, nome: resumo.name };
    try {
      const quiz = await deps.findById(resumo.id);
      if (!quiz) continue;
      const { doc, converted } = convertAllToBlocks(quiz.draftDocument);
      if (!converted) {
        linhas.push({ ...base, etapas: 0, situacao: "ja_em_blocos" });
        continue;
      }
      if (!opcoes.aplicar) {
        linhas.push({ ...base, etapas: converted, situacao: "seria_convertido" });
        continue;
      }
      const salvo = await deps.saveDraft(quiz.id, doc, quiz.draftRevision, {
        autor: opcoes.autor ?? AUTOR_SCRIPT,
        origem: "editor",
        resumo: `Tudo em blocos: ${converted} etapa(s) convertida(s), mesmo id`,
      });
      linhas.push(
        salvo.success
          ? { ...base, etapas: converted, situacao: "convertido" }
          : { ...base, etapas: converted, situacao: /alterado por outra pessoa|revis|conflit/i.test(String(salvo.error)) ? "conflito" : "erro", detalhe: String(salvo.error) },
      );
    } catch (error) {
      linhas.push({ ...base, etapas: 0, situacao: "erro", detalhe: error instanceof Error ? error.message : String(error) });
    }
  }
  return linhas;
}
