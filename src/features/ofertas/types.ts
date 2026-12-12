export const STATUS_OFERTA = ["na_fila", "coletando", "pronta", "parou", "falhou", "cancelada"] as const;
export type StatusOferta = (typeof STATUS_OFERTA)[number];

export const MOTIVO_SESSAO_EXPIRADA = "sessao_expirada";

export type PassoColeta = "abrir" | "ler" | "baixar" | "captura" | "salvar";

export type ProgressoOferta = {
  passo?: PassoColeta;
  arquivosFeitos?: number;
  arquivosTotal?: number;
  bytesBaixados?: number;
};

export type LinksOferta = {
  funilUrl?: string | null;
  funilUrlOriginal?: string | null;
  checkoutUrl?: string | null;
  libraryUrl?: string | null;
  libraryPageId?: string | null;
  libraryUrlCanonica?: string | null;
};

export type ArquivoOferta = {
  id: string;
  pasta: string;
  nome: string;
  tipo: string;
  bytes: number;
  status: "ok" | "falhou";
  erro: string | null;
  chave: string | null;
};

export type CapturaDaOferta = {
  id: string;
  status: string;
  telas: number | null;
  avisos: string[];
  quizId: string | null;
};

export type OfertaResumo = {
  id: string;
  fonteId: string;
  url: string;
  titulo: string | null;
  status: StatusOferta;
  motivo: string | null;
  progresso: ProgressoOferta;
  /** Arquivos baixados por pasta, para a coluna "Conteúdo" da lista. */
  porPasta: Record<string, number>;
  totalBytes: number;
  worker: string | null;
  capturaStatus: string | null;
  criadoEm: string;
  atualizadoEm: string;
  pegoEm: string | null;
};

export type OfertaDetalhe = OfertaResumo & {
  links: LinksOferta;
  avisos: string[];
  arquivos: ArquivoOferta[];
  captura: CapturaDaOferta | null;
};
