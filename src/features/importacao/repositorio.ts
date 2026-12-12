import type { Capturada } from "./captura";

export const STATUS_IMPORTAVEIS = ["pronta", "parou_no_limite"] as const;

export type CapturaCarregada = {
  id: string;
  status: string;
  nomeInterno: string | null;
  /** Quiz já criado a partir desta captura (coluna `capturas.quiz_id`). */
  quizId: string | null;
  captura: Capturada;
};

/** Lê as capturas feitas pelo worker (`capturas` + o captura.json guardado). */
export interface RepositorioDeCapturas {
  carregar(id: string): Promise<CapturaCarregada | null>;
  marcarQuiz(id: string, quizId: string): Promise<void>;
}
