import type {
  HistoricoEntrada,
  HistoricoResumo,
  NovaHistoricoEntrada,
  NovaProposta,
  Proposta,
  PropostaResumo,
  PropostaStatus,
} from "./types";

export type PropostaPatch = Partial<Pick<Proposta, "itens" | "status" | "resumo" | "documentoProposto" | "decididoEm" | "decididoPor">>;

export interface PropostaRepository {
  criar(nova: NovaProposta): Promise<Proposta>;
  buscar(id: string): Promise<Proposta | null>;
  /** Mais nova primeiro, sem os documentos. */
  listar(quizId: string, status?: PropostaStatus): Promise<PropostaResumo[]>;
  /** null se a proposta não existe. */
  atualizar(id: string, patch: PropostaPatch): Promise<Proposta | null>;
}

export type HistoricoPatch = Pick<HistoricoEntrada, "revisaoDepois" | "documentoDepois" | "resumo" | "atualizadoEm">;

export interface HistoricoRepository {
  /** Entrada mais recente do quiz (qualquer origem). */
  ultimo(quizId: string): Promise<HistoricoEntrada | null>;
  inserir(entrada: NovaHistoricoEntrada, agora: string): Promise<HistoricoEntrada>;
  atualizar(id: string, patch: HistoricoPatch): Promise<void>;
  buscar(id: string): Promise<HistoricoEntrada | null>;
  /** Mais nova primeiro, sem os documentos. */
  listar(quizId: string, limite: number): Promise<HistoricoResumo[]>;
}
