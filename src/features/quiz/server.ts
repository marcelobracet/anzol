import "server-only";
import { propostasStore } from "@/features/propostas/store";
import { devMemoryEnabled, devMemoryStore } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createQuizService } from "./service";
import { createSupabaseQuizRepository } from "./supabase-repository";

// O histórico do rascunho é gravado dentro de `saveDraft` do serviço (todo salvar do Studio e do MCP passa por aqui).
export const quizService = () =>
  createQuizService(devMemoryEnabled() ? devMemoryStore().quizzes : createSupabaseQuizRepository(supabaseAdmin()), propostasStore().historico);
