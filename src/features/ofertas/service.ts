import type { Result } from "@/features/quiz/types";
import { validarLinkOferta } from "./link";
import type { OfertaRepository } from "./repository";

export function createOfertaService(repo: OfertaRepository) {
  return {
    listar: () => repo.listar(),
    buscar: (id: string) => repo.buscar(id),

    /**
     * Enfileira a coleta de um link. Link já coletado antes: reaproveita a mesma oferta (uma linha por
     * swipe file) e só recoleta se ela não está em andamento.
     */
    async enfileirar(link: unknown, criadoPor: string): Promise<Result<{ id: string; jaExistia: boolean }>> {
      const valido = validarLinkOferta(link);
      if (!valido.success) return valido;
      const existente = await repo.acharPorFonteId(valido.data.fonteId);
      if (!existente) {
        const id = await repo.criar({ ...valido.data, criadoPor });
        return { success: true, data: { id, jaExistia: false } };
      }
      if (existente.status !== "na_fila" && existente.status !== "coletando") await repo.reiniciar(existente.id);
      return { success: true, data: { id: existente.id, jaExistia: true } };
    },

    async cancelar(id: string): Promise<Result<null>> {
      const oferta = await repo.acharPorId(id);
      if (!oferta) return { success: false, error: "Oferta não encontrada" };
      await repo.cancelar(id);
      return { success: true, data: null };
    },

    async recoletar(id: string): Promise<Result<null>> {
      const oferta = await repo.acharPorId(id);
      if (!oferta) return { success: false, error: "Oferta não encontrada" };
      if (oferta.status === "na_fila" || oferta.status === "coletando") return { success: false, error: "A coleta já está em andamento" };
      await repo.reiniciar(id);
      return { success: true, data: null };
    },
  };
}
export type OfertaService = ReturnType<typeof createOfertaService>;
