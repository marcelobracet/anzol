import type { OfertaDetalhe, OfertaResumo } from "./types";

export interface OfertaRepository {
  listar(): Promise<OfertaResumo[]>;
  buscar(id: string): Promise<OfertaDetalhe | null>;
  acharPorFonteId(fonteId: string): Promise<OfertaResumo | null>;
  acharPorId(id: string): Promise<OfertaResumo | null>;
  criar(dados: { fonteId: string; url: string; criadoPor: string }): Promise<string>;
  /** Cancela se ainda não terminou (na_fila, coletando ou parou). */
  cancelar(id: string): Promise<void>;
  /** Volta para a fila e apaga os arquivos já registrados; o worker coleta tudo de novo. */
  reiniciar(id: string): Promise<void>;
}
