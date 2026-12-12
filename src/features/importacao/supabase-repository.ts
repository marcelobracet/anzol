import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Capturada } from "./captura";
import type { RepositorioDeCapturas } from "./repositorio";

const LIMITE_BYTES = 30 * 1024 * 1024;

/**
 * O worker guarda o captura.json completo (grafo, mídias) e põe o endereço em `contagens.capturaJson`.
 * Por ora só lê endereço https (R2 público); caminho local do worker não é acessível ao app.
 */
export async function lerCapturaJson(endereco: string, doFetch: typeof fetch = fetch): Promise<unknown> {
  if (!/^https:\/\//i.test(endereco)) throw new Error("O captura.json ainda não está no armazenamento público (R2). Não dá para importar esta captura.");
  const r = await doFetch(endereco, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`Não consegui ler o captura.json (HTTP ${r.status})`);
  const texto = await r.text();
  if (texto.length > LIMITE_BYTES) throw new Error("captura.json grande demais");
  return JSON.parse(texto);
}

export function createSupabaseCapturas(db: SupabaseClient, ler: (endereco: string) => Promise<unknown> = lerCapturaJson): RepositorioDeCapturas {
  return {
    async carregar(id) {
      const { data, error } = await db.from("capturas").select("id, status, nome_interno, quiz_id, contagens").eq("id", id).maybeSingle();
      if (error) throw new Error(`Supabase: ${error.message}`);
      if (!data) return null;
      const endereco = (data.contagens as { capturaJson?: unknown } | null)?.capturaJson;
      if (typeof endereco !== "string" || !endereco) throw new Error("Esta captura ainda não tem captura.json guardado");
      const captura = Capturada.safeParse(await ler(endereco));
      if (!captura.success) throw new Error(`captura.json inválido: ${captura.error.issues[0]?.message}`);
      return { id: String(data.id), status: String(data.status), nomeInterno: (data.nome_interno as string | null) ?? null, quizId: (data.quiz_id as string | null) ?? null, captura: captura.data };
    },
    async marcarQuiz(id, quizId) {
      const { error } = await db.from("capturas").update({ quiz_id: quizId, atualizado_em: new Date().toISOString() }).eq("id", id);
      if (error) throw new Error(`Supabase: ${error.message}`);
    },
  };
}
