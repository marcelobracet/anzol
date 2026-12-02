import "server-only";
import { createSupabaseQuizRepository } from "@/features/quiz/supabase-repository";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";

export const createQuizRepositoryForRuntime = () =>
  devMemoryEnabled() ? devMemoryStore().quizzes : createSupabaseQuizRepository(supabaseAdmin());
