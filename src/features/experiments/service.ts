import type { QuizRepository } from "@/features/quiz/repository";
import type { Result } from "@/features/quiz/types";
import { ExperimentRunningError, type ExperimentRepository } from "./repository";
import { ExperimentInput, type Experiment } from "./schema";

export function createExperimentService(experiments: ExperimentRepository, quizzes: QuizRepository) {
  async function versionBelongs(quizId: string, versionId: string): Promise<boolean> {
    const version = await quizzes.findVersion(versionId);
    return version?.quizId === quizId;
  }

  return {
    running: (quizId: string) => experiments.running(quizId),
    list: (quizId: string) => experiments.list(quizId),

    async start(quizId: string, raw: unknown): Promise<Result<Experiment>> {
      const quiz = await quizzes.findById(quizId);
      if (!quiz || quiz.status !== "published") return { success: false, error: "Publique o quiz antes de testar" };
      const parsed = ExperimentInput.safeParse(raw);
      if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Teste inválido" };
      for (const variant of parsed.data.variants) {
        if (!(await versionBelongs(quizId, variant.versionId))) return { success: false, error: "Versão não encontrada" };
      }
      try {
        return { success: true, data: await experiments.start(quizId, parsed.data) };
      } catch (error) {
        if (error instanceof ExperimentRunningError) return { success: false, error: error.message };
        throw error;
      }
    },

    // Encerra o teste. Com vencedora, ela passa a ser a versão publicada para todo mundo.
    async stop(quizId: string, winnerVersionId: string | null): Promise<Result<null>> {
      const running = await experiments.running(quizId);
      if (!running) return { success: false, error: "Nenhum teste rodando" };
      if (winnerVersionId && !running.variants.some((v) => v.versionId === winnerVersionId)) {
        return { success: false, error: "A vencedora precisa ser uma das variantes" };
      }
      if (winnerVersionId) await quizzes.setPublishedVersion(quizId, winnerVersionId);
      await experiments.stop(running.id, winnerVersionId);
      return { success: true, data: null };
    },
  };
}

export type ExperimentService = ReturnType<typeof createExperimentService>;
