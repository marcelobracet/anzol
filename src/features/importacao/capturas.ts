import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Linha de `capturas` com o que o criar_quiz precisa. `resultado` é o captura.json inteiro, ainda não validado. */
export type CapturaGravada = { id: string; status: string; resultado: unknown; quizId: string | null };

export interface CapturaRepository {
  buscar(id: string): Promise<CapturaGravada | null>;
  /** Vincula a captura ao quiz montado a partir dela (`capturas.quiz_id`). */
  ligarQuiz(id: string, quizId: string): Promise<void>;
}

export function createSupabaseCapturaRepository(db: SupabaseClient): CapturaRepository {
  const capturas = () => db.from("capturas");
  const check = (error: { message: string } | null) => {
    if (error) throw new Error(`Supabase capturas: ${error.message}`);
  };
  return {
    async buscar(id) {
      const { data, error } = await capturas().select("id, status, resultado, quiz_id").eq("id", id).maybeSingle();
      check(error);
      return data ? { id: String(data.id), status: String(data.status), resultado: data.resultado ?? null, quizId: data.quiz_id ?? null } : null;
    },
    async ligarQuiz(id, quizId) {
      const { error } = await capturas().update({ quiz_id: quizId, atualizado_em: new Date().toISOString() }).eq("id", id);
      check(error);
    },
  };
}

/** Para o modo de desenvolvimento sem banco e para os testes. */
export function createInMemoryCapturaRepository(iniciais: CapturaGravada[] = []): CapturaRepository & { linhas: Map<string, CapturaGravada> } {
  const linhas = new Map(iniciais.map((c) => [c.id, structuredClone(c)]));
  return {
    linhas,
    async buscar(id) {
      const c = linhas.get(id);
      return c ? structuredClone(c) : null;
    },
    async ligarQuiz(id, quizId) {
      const c = linhas.get(id);
      if (c) c.quizId = quizId;
    },
  };
}
