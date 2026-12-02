import "server-only";
import { createSupabaseQuizRepository } from "@/features/quiz/supabase-repository";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createSupabaseExperimentRepository } from "./supabase-repository";
import { createExperimentService } from "./service";

export function experimentRepository() {
  return devMemoryEnabled() ? devMemoryStore().experiments : createSupabaseExperimentRepository(supabaseAdmin());
}

export function experimentService() {
  const quizzes = devMemoryEnabled() ? devMemoryStore().quizzes : createSupabaseQuizRepository(supabaseAdmin());
  return createExperimentService(experimentRepository(), quizzes);
}
