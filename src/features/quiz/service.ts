import type { HistoricoRepository } from "@/features/propostas/repository";
import type { SaveMeta } from "@/features/propostas/types";
import { deepEqual, resumoDaMudanca } from "@/features/propostas/units";
import { validateForPublish } from "./document/publish-rules";
import { createEmptyDocument, parseDocument } from "./document/schema";
import { RevisionConflictError, SlugTakenError, type PublishedVersion, type QuizRepository } from "./repository";
import { QuizMetaInput, type QuizRecord, type QuizSummary, type Result } from "./types";

const NOT_FOUND = { success: false, error: "Quiz não encontrado" } as const;
const SLUG_TAKEN = { success: false, error: "Esse slug já está em uso" } as const;
const CONFLICT = { success: false, error: "O rascunho foi alterado por outra pessoa. Recarregue." } as const;

function parseMeta(input: unknown): Result<QuizMetaInput> {
  const result = QuizMetaInput.safeParse(input);
  if (result.success) return { success: true, data: result.data };
  return { success: false, error: result.error.issues[0]?.message ?? "Dados inválidos" };
}

async function withSlugCheck<T>(run: () => Promise<T>): Promise<Result<T>> {
  try {
    return { success: true, data: await run() };
  } catch (error) {
    if (error instanceof SlugTakenError) return SLUG_TAKEN;
    throw error;
  }
}

/** Sessão de edição do Studio: saves da mesma pessoa dentro desta janela viram uma só entrada do histórico. */
export const SESSAO_EDICAO_MS = 10 * 60 * 1000;

export function createQuizService(repo: QuizRepository, history?: HistoricoRepository, now: () => Date = () => new Date()) {
  // Uma entrada por sessão de edição (docs/mcp-contrato.md): só o editor agrupa; as demais origens são uma entrada cada.
  async function registrar(before: QuizRecord, after: QuizRecord, meta: SaveMeta): Promise<void> {
    if (!history) return;
    const agora = now();
    const last = await history.ultimo(before.id);
    const mesclavel =
      meta.origem === "editor" &&
      last !== null &&
      last.origem === "editor" &&
      last.autor === meta.autor &&
      last.revisaoDepois === before.draftRevision &&
      agora.getTime() - Date.parse(last.atualizadoEm) < SESSAO_EDICAO_MS;
    const igual = deepEqual(before.draftDocument, after.draftDocument);
    if (igual && !mesclavel) return; // autosave reenviando o mesmo documento
    if (mesclavel) {
      await history.atualizar(last.id, {
        revisaoDepois: after.draftRevision,
        documentoDepois: after.draftDocument,
        resumo: resumoDaMudanca(last.documentoAntes, after.draftDocument),
        atualizadoEm: agora.toISOString(),
      });
      return;
    }
    await history.inserir(
      {
        quizId: before.id,
        revisaoAntes: before.draftRevision,
        revisaoDepois: after.draftRevision,
        autor: meta.autor,
        origem: meta.origem,
        resumo: meta.resumo ?? resumoDaMudanca(before.draftDocument, after.draftDocument),
        documentoAntes: before.draftDocument,
        documentoDepois: after.draftDocument,
        propostaId: meta.propostaId ?? null,
        desfazId: meta.desfazId ?? null,
      },
      agora.toISOString(),
    );
  }

  /** `meta` diz quem salva e por quê; sem ela (ou sem repositório de histórico) nada é registrado. */
  async function saveDraft(id: string, rawDocument: unknown, expectedRevision: number, meta?: SaveMeta): Promise<Result<QuizRecord>> {
    const parsed = parseDocument(rawDocument);
    if (!parsed.success) return { success: false, error: parsed.error };
    const before = history && meta ? await repo.findById(id) : null;
    let saved: QuizRecord;
    try {
      saved = await repo.saveDraft(id, parsed.data, expectedRevision);
    } catch (error) {
      if (error instanceof RevisionConflictError) return CONFLICT;
      throw error;
    }
    if (before && meta) {
      // O rascunho já foi gravado: falha no histórico não pode perder a edição de quem está digitando.
      await registrar(before, saved, meta).catch((error) => console.error("[historico] não registrou", error));
    }
    return { success: true, data: saved };
  }

  return {
    list(): Promise<QuizSummary[]> {
      return repo.list();
    },

    findById(id: string): Promise<QuizRecord | null> {
      return repo.findById(id);
    },

    async create(input: unknown, user: string, document = createEmptyDocument()): Promise<Result<QuizRecord>> {
      const meta = parseMeta(input);
      if (!meta.success) return meta;
      return withSlugCheck(() => repo.create({ ...meta.data, draftDocument: document, createdBy: user }));
    },

    async updateMeta(id: string, input: unknown): Promise<Result<QuizRecord>> {
      const meta = parseMeta(input);
      if (!meta.success) return meta;
      const result = await withSlugCheck(() => repo.updateMeta(id, meta.data));
      if (result.success && !result.data) return NOT_FOUND;
      return result as Result<QuizRecord>;
    },

    // Cópia para outro locale/oferta: mesma estrutura, textos a traduzir no editor.
    async duplicate(id: string, input: unknown, user: string): Promise<Result<QuizRecord>> {
      const meta = parseMeta(input);
      if (!meta.success) return meta;
      const source = await repo.findById(id);
      if (!source) return NOT_FOUND;
      return withSlugCheck(() =>
        repo.create({ ...meta.data, draftDocument: structuredClone(source.draftDocument), createdBy: user }),
      );
    },

    saveDraft,

    // Publica exatamente a revisão que o usuário está vendo; regras de publicação valem aqui.
    async publish(id: string, expectedRevision: number, user: string, now = new Date()): Promise<Result<PublishedVersion>> {
      const quiz = await repo.findById(id);
      if (!quiz || quiz.status === "archived") return NOT_FOUND;
      if (quiz.draftRevision !== expectedRevision) return CONFLICT;
      const issues = validateForPublish(quiz.draftDocument, now);
      if (issues.length > 0) return { success: false, error: issues.map((i) => i.message).join(" · ") };
      try {
        return { success: true, data: await repo.publish(id, expectedRevision, user) };
      } catch (error) {
        if (error instanceof RevisionConflictError) return CONFLICT;
        throw error;
      }
    },

    findVersion(versionId: string) {
      return repo.findVersion(versionId);
    },

    listVersions(quizId: string) {
      return repo.listVersions(quizId);
    },

    // Rollback não cria versão: só volta o ponteiro de publicação (o histórico segue imutável).
    async rollback(quizId: string, versionId: string): Promise<Result<{ versionNumber: number }>> {
      const quiz = await repo.findById(quizId);
      if (!quiz || quiz.status === "archived") return NOT_FOUND;
      const version = await repo.findVersion(versionId);
      if (!version || version.quizId !== quizId) return { success: false, error: "Versão não encontrada" };
      await repo.setPublishedVersion(quizId, versionId);
      return { success: true, data: { versionNumber: version.versionNumber } };
    },

    // Nova versão igual a uma existente; a publicada continua a mesma (útil para teste A/A ou variante base).
    async duplicateVersion(quizId: string, versionId: string, user: string): Promise<Result<PublishedVersion>> {
      const created = await repo.duplicateVersion(quizId, versionId, user);
      return created ? { success: true, data: created } : { success: false, error: "Versão não encontrada" };
    },

    // Traz uma versão antiga para o rascunho, para editar a partir dela.
    async restoreToDraft(quizId: string, versionId: string, expectedRevision: number, autor?: string): Promise<Result<QuizRecord>> {
      const version = await repo.findVersion(versionId);
      if (!version || version.quizId !== quizId) return { success: false, error: "Versão não encontrada" };
      const meta: SaveMeta | undefined = autor ? { autor, origem: "restaurar", resumo: `Restaurou a versão ${version.versionNumber}` } : undefined;
      return saveDraft(quizId, structuredClone(version.document), expectedRevision, meta);
    },

    async archive(id: string): Promise<Result<null>> {
      return (await repo.archive(id)) ? { success: true, data: null } : NOT_FOUND;
    },
  };
}

export type QuizService = ReturnType<typeof createQuizService>;
