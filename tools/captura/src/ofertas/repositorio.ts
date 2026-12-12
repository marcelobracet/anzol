import type { LinksOferta, PreviewArquivo } from "./conteudo.ts";

export const STATUS_OFERTA = ["na_fila", "coletando", "pronta", "parou", "falhou", "cancelada"] as const;
export type StatusOferta = (typeof STATUS_OFERTA)[number];

export const MOTIVO_SESSAO_EXPIRADA = "sessao_expirada";

/** Oferta já pega por um worker. */
export interface OfertaPega {
  id: string;
  fonte: string;
  fonteId: string;
  url: string;
  tentativas: number;
}

export interface Progresso {
  passo: "abrir" | "ler" | "baixar" | "captura" | "salvar";
  arquivosFeitos?: number;
  arquivosTotal?: number;
  bytesBaixados?: number;
}

export interface ArquivoGravado {
  pasta: string;
  nome: string;
  tipo: string;
  bytes: number;
  /** Sem o parâmetro k. */
  urlOrigem: string;
  chaveArmazenamento: string | null;
  preview: PreviewArquivo | null;
  status: "ok" | "falhou";
  erro: string | null;
}

export interface ConteudoLido { titulo: string | null; links: LinksOferta; publico: unknown | null }

export interface TravadasDevolvidas { devolvidas: number; falhadas: number }

/** Contrato entre o coletor/worker e o banco (Supabase em produção, memória nos testes). */
export interface RepositorioOfertas {
  /** Atômico: dois workers nunca recebem a mesma oferta. Marca `coletando` e soma uma tentativa. */
  pegarProxima(worker: string): Promise<OfertaPega | null>;
  batimento(id: string): Promise<void>;
  estaCancelada(id: string): Promise<boolean>;
  salvarConteudo(id: string, c: ConteudoLido): Promise<void>;
  progresso(id: string, p: Progresso): Promise<void>;
  /** Idempotente por (oferta, pasta, nome). */
  registrarArquivo(id: string, a: ArquivoGravado): Promise<void>;
  /** Cria o pedido em `capturas` com o funil limpo e devolve o id. */
  enfileirarCaptura(id: string, funilUrl: string): Promise<string>;
  /** Só vale se ainda está `coletando`. */
  concluir(id: string, r: { capturaId: string | null; totalBytes: number; avisos: string[] }): Promise<void>;
  /** Só vale se ainda está `coletando`. Ex.: sessão expirada. */
  parar(id: string, motivo: string): Promise<void>;
  /** Só vale se ainda está `coletando`. */
  falhar(id: string, motivo: string): Promise<void>;
  /** `parou` por sessão expirada volta para `na_fila` (alguém entrou de novo). Devolve quantas. */
  retomarParadasPorSessao(): Promise<number>;
  devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas>;
}
