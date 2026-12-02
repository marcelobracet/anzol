import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ExperimentRunningError, type ExperimentRepository } from "./repository";
import { ExperimentVariant, type Experiment } from "./schema";

const UNIQUE_VIOLATION = "23505";

type Row = {
  id: string;
  quiz_id: string;
  name: string;
  status: "running" | "stopped";
  variants: unknown;
  started_at: string;
  stopped_at: string | null;
  winner_version_id: string | null;
};

function toExperiment(row: Row): Experiment {
  return {
    id: row.id,
    quizId: row.quiz_id,
    name: row.name,
    status: row.status,
    variants: ExperimentVariant.array().parse(row.variants),
    startedAt: row.started_at,
    stoppedAt: row.stopped_at,
    winnerVersionId: row.winner_version_id,
  };
}

export function createSupabaseExperimentRepository(db: SupabaseClient): ExperimentRepository {
  return {
    async running(quizId) {
      const { data, error } = await db.from("experiments").select("*").eq("quiz_id", quizId).eq("status", "running").maybeSingle();
      if (error) throw new Error(`Supabase experiments: ${error.message}`);
      return data ? toExperiment(data as Row) : null;
    },
    async list(quizId) {
      const { data, error } = await db.from("experiments").select("*").eq("quiz_id", quizId).order("started_at", { ascending: false });
      if (error) throw new Error(`Supabase experiments: ${error.message}`);
      return (data as Row[]).map(toExperiment);
    },
    async start(quizId, input) {
      const { data, error } = await db
        .from("experiments")
        .insert({ quiz_id: quizId, name: input.name, variants: input.variants })
        .select("*")
        .single();
      if (error?.code === UNIQUE_VIOLATION) throw new ExperimentRunningError();
      if (error) throw new Error(`Supabase experiments: ${error.message}`);
      return toExperiment(data as Row);
    },
    async stop(experimentId, winnerVersionId) {
      const { error } = await db
        .from("experiments")
        .update({ status: "stopped", stopped_at: new Date().toISOString(), winner_version_id: winnerVersionId })
        .eq("id", experimentId)
        .eq("status", "running");
      if (error) throw new Error(`Supabase experiments: ${error.message}`);
    },
  };
}
