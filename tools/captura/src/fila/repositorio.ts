import type { Tela } from "../esquema.ts";

export const STATUS_CAPTURA = ["na_fila", "capturando", "pronta", "parou_no_limite", "falhou", "cancelada"] as const;
export type StatusCaptura = (typeof STATUS_CAPTURA)[number];

export interface LimitesPedido { maxTelas?: number; maxCaminhos?: number; maxArquivoMb?: number }

/** Pedido de captura já pego por um worker. */
export interface Pedido {
  id: string;
  url: string;
  idioma: string | null;
  nomeInterno: string | null;
  limites: LimitesPedido;
  /** Já contando esta: 1 na primeira vez que o pedido é pego. */
  tentativas: number;
}

export interface TelaGravada {
  dados: Tela;
  /** Onde o print ficou guardado (caminho local por ora, URL do R2 depois). */
  printUrl: string | null;
}

export interface ResultadoCaptura {
  status: "pronta" | "parou_no_limite";
  avisos: string[];
  /** Totais (telas, arestas, mídias) e `capturaJson`: onde o captura.json completo foi guardado. */
  contagens: Record<string, unknown>;
  /** O captura.json inteiro. Vai para `capturas.resultado`, de onde o app monta o quiz sem ler o disco da VPS. */
  captura?: unknown;
}

export interface TravadasDevolvidas { devolvidas: number; falhadas: number }

/** Contrato entre o worker e o banco (Supabase em produção, memória nos testes). */
export interface RepositorioCapturas {
  /** Atômico: dois workers nunca recebem o mesmo pedido. Marca `capturando` e soma uma tentativa. */
  pegarProximo(worker: string): Promise<Pedido | null>;
  /** Idempotente por (id, indice): regravar a mesma tela troca os dados. */
  registrarTela(id: string, indice: number, tela: TelaGravada): Promise<void>;
  batimento(id: string): Promise<void>;
  /** Só vale se o pedido ainda está `capturando` (uma captura cancelada não vira `pronta`). */
  concluir(id: string, resultado: ResultadoCaptura): Promise<void>;
  /** Só vale se o pedido ainda está `capturando`. */
  falhar(id: string, erro: string): Promise<void>;
  estaCancelada(id: string): Promise<boolean>;
  /**
   * `capturando` sem batimento há mais de `limiteMs`: volta para `na_fila` (apagando as telas
   * parciais) se ainda tem tentativas; senão vira `falhou`.
   */
  devolverTravadas(limiteMs: number, maxTentativas: number): Promise<TravadasDevolvidas>;
}
