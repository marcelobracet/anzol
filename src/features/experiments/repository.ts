import type { Experiment, ExperimentInput } from "./schema";

export class ExperimentRunningError extends Error {
  constructor() {
    super("Já existe um teste A/B rodando neste quiz");
  }
}

export interface ExperimentRepository {
  running(quizId: string): Promise<Experiment | null>;
  /** Mais novo primeiro. */
  list(quizId: string): Promise<Experiment[]>;
  /** @throws ExperimentRunningError */
  start(quizId: string, input: ExperimentInput): Promise<Experiment>;
  stop(experimentId: string, winnerVersionId: string | null): Promise<void>;
}

// Para dev sem banco e testes. Mesma regra do índice único do Postgres: um rodando por quiz.
export function createInMemoryExperimentRepository(): ExperimentRepository & { rows: Experiment[] } {
  const rows: Experiment[] = [];
  return {
    rows,
    async running(quizId) {
      return rows.find((e) => e.quizId === quizId && e.status === "running") ?? null;
    },
    async list(quizId) {
      return rows.filter((e) => e.quizId === quizId).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    },
    async start(quizId, input) {
      if (rows.some((e) => e.quizId === quizId && e.status === "running")) throw new ExperimentRunningError();
      const experiment: Experiment = {
        ...input,
        id: crypto.randomUUID(),
        quizId,
        status: "running",
        startedAt: new Date().toISOString(),
        stoppedAt: null,
        winnerVersionId: null,
      };
      rows.push(experiment);
      return experiment;
    },
    async stop(experimentId, winnerVersionId) {
      const row = rows.find((e) => e.id === experimentId);
      if (row && row.status === "running") Object.assign(row, { status: "stopped", stoppedAt: new Date().toISOString(), winnerVersionId });
    },
  };
}
