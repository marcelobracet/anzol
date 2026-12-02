import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { parseToken, pickVariant } from "@/features/experiments/assign";
import { experimentRepository } from "@/features/experiments/server";
import type { Experiment } from "@/features/experiments/schema";
import { createQuizRepositoryForRuntime } from "./quiz-repository";
import { createDemoSource, DEMO_HOST, type PublishedQuiz } from "./published-source";
import { createRepositorySource } from "./repository-source";
import { runtimeTags } from "./runtime-tags";
import { createSupabaseSource } from "./supabase-source";

// O demo só existe em `next dev`; nunca em build de produção nem em previews.
const demoEnabled = () => process.env.NODE_ENV === "development" && process.env.VERCEL_ENV === undefined;

// Lê o snapshot publicado (nunca o rascunho). Cache por host/slug, invalidado por tag ao publicar.
export async function loadPublishedQuiz(host: string, slug: string | null): Promise<PublishedQuiz | null> {
  "use cache";
  cacheTag(runtimeTags.host(host));
  cacheLife("days");

  const source =
    host === DEMO_HOST && demoEnabled()
      ? createDemoSource()
      : devMemoryEnabled()
        ? createRepositorySource(devMemoryStore().quizzes, devMemoryStore().domains)
        : createSupabaseSource(supabaseAdmin());
  const quiz = await source.find(host, slug);
  if (quiz) cacheTag(runtimeTags.quiz(quiz.quizId));
  return quiz;
}

// Teste A/B rodando no quiz (ou null). Mesmo cache e tag do quiz: iniciar ou encerrar invalida.
async function loadRunningExperiment(quizId: string): Promise<Experiment | null> {
  "use cache";
  cacheTag(runtimeTags.quiz(quizId));
  cacheLife("days");
  // Falha no teste A/B não pode derrubar o funil: sem experimento, serve a publicada.
  return experimentRepository().running(quizId).catch((error) => {
    console.error("[ab] falha ao ler experimento", error);
    return null;
  });
}

// Uma versão específica do quiz (imutável). null se não pertencer ao quiz.
async function loadVersion(quizId: string, versionId: string) {
  "use cache";
  cacheTag(runtimeTags.quiz(quizId));
  cacheLife("days");
  const version = await createQuizRepositoryForRuntime().findVersion(versionId);
  return version && version.quizId === quizId ? version : null;
}

function asVariant(quiz: PublishedQuiz, experiment: Experiment, versionId: string, key: string, version: { id: string; versionNumber: number; document: PublishedQuiz["document"] }): PublishedQuiz {
  return { ...quiz, versionId: version.id, versionNumber: version.versionNumber, document: version.document, variant: { experimentId: experiment.id, key } };
}

// O que este visitante vê: a versão sorteada pelo token (ver experiments/assign.ts) ou a publicada.
export async function loadQuizForVisitor(host: string, slug: string | null, token: string | undefined): Promise<PublishedQuiz | null> {
  const quiz = await loadPublishedQuiz(host, slug);
  if (!quiz || host === DEMO_HOST) return quiz;
  const experiment = await loadRunningExperiment(quiz.quizId);
  if (!experiment) return quiz;
  const variant = pickVariant(experiment.variants, parseToken(token)) ?? pickVariant(experiment.variants, null);
  if (!variant) return quiz;
  const version = variant.versionId === quiz.versionId ? { id: quiz.versionId, versionNumber: quiz.versionNumber, document: quiz.document } : await loadVersion(quiz.quizId, variant.versionId);
  return version ? asVariant(quiz, experiment, variant.versionId, variant.key, version) : quiz;
}

// Para o rastreamento: aceita a versão que o navegador diz ter visto só se for a publicada ou uma variante do teste ativo.
export async function loadQuizForEvent(host: string, slug: string | null, versionId: string | undefined): Promise<PublishedQuiz | null> {
  const quiz = await loadPublishedQuiz(host, slug);
  if (!quiz || !versionId || versionId === quiz.versionId || host === DEMO_HOST) return quiz;
  const experiment = await loadRunningExperiment(quiz.quizId);
  const variant = experiment?.variants.find((v) => v.versionId === versionId);
  if (!experiment || !variant) return quiz;
  const version = await loadVersion(quiz.quizId, versionId);
  return version ? asVariant(quiz, experiment, versionId, variant.key, version) : quiz;
}
