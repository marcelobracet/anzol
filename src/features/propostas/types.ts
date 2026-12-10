import type { QuizDocument } from "@/features/quiz/document/schema";

// ---- proposta ----

export const PROPOSTA_ORIGENS = ["mcp", "importacao", "editor"] as const;
export type PropostaOrigem = (typeof PROPOSTA_ORIGENS)[number];

/** `aberta` tem item pendente; as demais são finais. `parcial` = parte aceita, parte recusada/obsoleta. */
export const PROPOSTA_STATUS = ["aberta", "aceita", "recusada", "parcial", "obsoleta"] as const;
export type PropostaStatus = (typeof PROPOSTA_STATUS)[number];

/**
 * A unidade de aceite é a etapa, o tema, a navegação, a oferta e a ordem das etapas (docs/mcp-contrato.md,
 * "Aceitar por etapa"). Dentro de uma unidade é tudo ou nada.
 */
export type ItemTipo = "etapa" | "ordem" | "tema" | "navegacao" | "oferta";
export type ItemAcao = "adicionar" | "remover" | "editar";
/** `obsoleto`: a unidade mudou no Studio depois da proposta (ou já não existe); precisa ser refeita pelo MCP. */
export type ItemStatus = "pendente" | "aceito" | "recusado" | "obsoleto";

export type PropostaItem = {
  /** Estável: `etapa:<id>`, `oferta:<id>`, `tema`, `navegacao`, `ordem:etapas`. */
  id: string;
  tipo: ItemTipo;
  alvo: string;
  acao: ItemAcao;
  /** Texto para a tela (título da etapa, "Tema"...). */
  rotulo: string;
  /** Estado da unidade em `revisaoBase` (null quando é adição). */
  antes: unknown;
  /** Estado proposto (null quando é remoção). */
  depois: unknown;
  /** Só etapa adicionada: id da etapa anterior no documento proposto (null = primeira). */
  apos?: string | null;
  /** Só `editar`: campos de primeiro nível que mudaram. */
  campos?: string[];
  status: ItemStatus;
  motivo?: string;
};

export type Proposta = {
  id: string;
  quizId: string;
  revisaoBase: number;
  autor: string;
  origem: PropostaOrigem;
  status: PropostaStatus;
  resumo: string;
  itens: PropostaItem[];
  /** Rascunho em `revisaoBase` e o documento proposto (para acrescentar operações e para a prévia). */
  documentoBase: QuizDocument;
  documentoProposto: QuizDocument;
  criadoEm: string;
  decididoEm: string | null;
  decididoPor: string | null;
};

export type NovaProposta = Pick<
  Proposta,
  "quizId" | "revisaoBase" | "autor" | "origem" | "resumo" | "itens" | "documentoBase" | "documentoProposto"
>;

/** Sem os documentos: o que as listas devolvem. */
export type PropostaResumo = Omit<Proposta, "documentoBase" | "documentoProposto">;

// ---- histórico ----

export const HISTORICO_ORIGENS = ["editor", "mcp", "proposta", "desfazer", "restaurar", "importacao"] as const;
export type HistoricoOrigem = (typeof HISTORICO_ORIGENS)[number];

export type HistoricoResumo = {
  id: string;
  quizId: string;
  revisaoAntes: number;
  revisaoDepois: number;
  autor: string;
  origem: HistoricoOrigem;
  resumo: string;
  propostaId: string | null;
  /** Entrada que esta desfez. */
  desfazId: string | null;
  criadoEm: string;
  atualizadoEm: string;
};
export type HistoricoEntrada = HistoricoResumo & { documentoAntes: QuizDocument; documentoDepois: QuizDocument };
export type NovaHistoricoEntrada = Omit<HistoricoEntrada, "id" | "criadoEm" | "atualizadoEm">;

/** Quem salva e por quê; o serviço do quiz grava o histórico com isto. */
export type SaveMeta = { autor: string; origem: HistoricoOrigem; resumo?: string; propostaId?: string; desfazId?: string };
