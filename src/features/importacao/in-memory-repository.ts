import type { CapturaCarregada, RepositorioDeCapturas } from "./repositorio";

// Testes e `next dev` sem Supabase.
export function createInMemoryCapturas(linhas: CapturaCarregada[] = []): RepositorioDeCapturas & { linhas: CapturaCarregada[] } {
  const rows = linhas.map((l) => structuredClone(l));
  return {
    linhas: rows,
    async carregar(id) {
      const r = rows.find((x) => x.id === id);
      return r ? structuredClone(r) : null;
    },
    async marcarQuiz(id, quizId) {
      const r = rows.find((x) => x.id === id);
      if (r) r.quizId = quizId;
    },
  };
}
