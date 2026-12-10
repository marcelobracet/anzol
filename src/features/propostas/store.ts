import "server-only";
import { devMemoryEnabled } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createInMemoryHistoricoRepository, createInMemoryPropostaRepository } from "./in-memory-repository";
import type { HistoricoRepository, PropostaRepository } from "./repository";
import { createSupabaseHistoricoRepository, createSupabasePropostaRepository } from "./supabase-repository";

type Store = { propostas: PropostaRepository; historico: HistoricoRepository };
const globalStore = globalThis as typeof globalThis & { __anzolPropostasStore?: Store };

// Em `next dev` sem Supabase fica na memória (some ao reiniciar), como o resto do store de desenvolvimento.
export function propostasStore(): Store {
  if (!devMemoryEnabled()) {
    const db = supabaseAdmin();
    return { propostas: createSupabasePropostaRepository(db), historico: createSupabaseHistoricoRepository(db) };
  }
  globalStore.__anzolPropostasStore ??= { propostas: createInMemoryPropostaRepository(), historico: createInMemoryHistoricoRepository() };
  return globalStore.__anzolPropostasStore;
}
