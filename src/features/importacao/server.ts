import "server-only";
import { propostaService } from "@/features/propostas/server";
import { quizService } from "@/features/quiz/server";
import { devMemoryEnabled } from "@/lib/dev/memory-store";
import { cloudinaryUploadEnv } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Captura } from "./captura";
import { createInMemoryCapturaRepository, createSupabaseCapturaRepository } from "./capturas";
import type { CopiarDeps } from "./copiar";
import { subirMidias, type ResultadoEnvio } from "./subir-midias";
import { tradutorPadrao } from "./traduzir";

export const capturaRepository = () => (devMemoryEnabled() ? createInMemoryCapturaRepository() : createSupabaseCapturaRepository(supabaseAdmin()));

/** Envia as imagens da captura ao Cloudinary; sem credenciais, o rascunho sai com as marcações [IMG]. */
export async function subirMidiasDoStudio(captura: Captura, capturaId: string): Promise<ResultadoEnvio> {
  let env: ReturnType<typeof cloudinaryUploadEnv>;
  try {
    env = cloudinaryUploadEnv();
  } catch {
    return { midias: new Map(), avisos: ["Cloudinary não configurado: as imagens ficam marcadas com [IMG] para subir pelo Studio"] };
  }
  const credenciais = { cloudName: env.CLOUDINARY_CLOUD_NAME, apiKey: env.CLOUDINARY_API_KEY, apiSecret: env.CLOUDINARY_API_SECRET };
  return subirMidias(captura, credenciais, { pasta: `anzol/original/${capturaId}` });
}

export const copiarDeps = (): CopiarDeps => ({
  capturas: capturaRepository(),
  quizzes: quizService(),
  propostas: propostaService(),
  subirMidias: subirMidiasDoStudio,
  tradutor: tradutorPadrao(),
});
