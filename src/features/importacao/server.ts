import "server-only";
import { propostaService } from "@/features/propostas/server";
import { quizService } from "@/features/quiz/server";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createInMemoryCapturas } from "./in-memory-repository";
import { createServicoImportacao } from "./servico";
import { createSupabaseCapturas } from "./supabase-repository";
import { tradutorPadrao } from "./traduzir";
import { devMemoryEnabled } from "@/lib/dev/memory-store";

export const servicoImportacao = () =>
  createServicoImportacao({
    capturas: devMemoryEnabled() ? createInMemoryCapturas() : createSupabaseCapturas(supabaseAdmin()),
    quizzes: quizService(),
    propostas: propostaService(),
    tradutor: tradutorPadrao(),
  });
