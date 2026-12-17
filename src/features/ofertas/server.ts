import "server-only";
import { devMemoryEnabled } from "@/lib/dev/memory-store";
import { supabaseAdmin } from "@/lib/supabase/server";
import { createInMemoryOfertaRepository } from "./in-memory-repository";
import type { OfertaRepository } from "./repository";
import { createOfertaService } from "./service";
import { createSupabaseOfertaRepository } from "./supabase-repository";

const globalOfertas = globalThis as typeof globalThis & { __anzolDevOfertas?: OfertaRepository };

export const ofertaRepository = (): OfertaRepository =>
  devMemoryEnabled()
    ? (globalOfertas.__anzolDevOfertas ??= createInMemoryOfertaRepository())
    : createSupabaseOfertaRepository(supabaseAdmin());

export const ofertaService = () => createOfertaService(ofertaRepository());
