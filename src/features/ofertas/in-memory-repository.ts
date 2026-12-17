import type { OfertaRepository } from "./repository";
import type { ArquivoOferta, CapturaDaOferta, LinksOferta, OfertaDetalhe, OfertaResumo } from "./types";

type Linha = OfertaDetalhe;

/** Para o modo de desenvolvimento sem banco e para os testes. Quem coleta de verdade é o worker (tools/captura). */
export function createInMemoryOfertaRepository(iniciais: Linha[] = []): OfertaRepository & { linhas: Map<string, Linha> } {
  const linhas = new Map(iniciais.map((o) => [o.id, structuredClone(o)]));
  const resumo = (o: Linha): OfertaResumo => {
    const copia: Partial<Linha> = structuredClone(o);
    delete copia.links; delete copia.avisos; delete copia.arquivos; delete copia.captura;
    return copia as OfertaResumo;
  };
  return {
    linhas,
    async listar() {
      return [...linhas.values()].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).map(resumo);
    },
    async buscar(id) {
      const o = linhas.get(id);
      return o ? structuredClone(o) : null;
    },
    async acharPorFonteId(fonteId) {
      const o = [...linhas.values()].find((l) => l.fonteId === fonteId);
      return o ? resumo(o) : null;
    },
    async acharPorId(id) {
      const o = linhas.get(id);
      return o ? resumo(o) : null;
    },
    async criar({ fonteId, url }) {
      const id = crypto.randomUUID();
      const agora = new Date().toISOString();
      linhas.set(id, {
        id, fonteId, url, titulo: null, status: "na_fila", motivo: null, progresso: {}, porPasta: {}, totalBytes: 0, worker: null,
        capturaStatus: null, criadoEm: agora, atualizadoEm: agora, pegoEm: null,
        links: {} as LinksOferta, avisos: [], arquivos: [] as ArquivoOferta[], captura: null as CapturaDaOferta | null,
      });
      return id;
    },
    async cancelar(id) {
      const o = linhas.get(id);
      if (o && ["na_fila", "coletando", "parou"].includes(o.status)) o.status = "cancelada";
    },
    async vincularCaptura(id, capturaId, anterior) {
      const o = linhas.get(id);
      if (!o || (o.captura?.id ?? null) !== anterior) return false;
      o.captura = { id: capturaId, status: "na_fila", telas: null, avisos: [], quizId: null };
      o.capturaStatus = "na_fila";
      return true;
    },

    async reiniciar(id) {
      const o = linhas.get(id);
      if (!o) return;
      Object.assign(o, { status: "na_fila", motivo: null, progresso: {}, porPasta: {}, totalBytes: 0, worker: null, arquivos: [], avisos: [] });
    },
  };
}
