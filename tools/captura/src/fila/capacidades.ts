/** Versão deste worker. Sobe quando uma mudança no worker exige que os antigos parem de pegar trabalho. */
export const VERSAO_WORKER = 1;

/** O que o worker informa ao banco ao pedir trabalho (migração 0020). */
export interface Capacidades {
  versao: number;
  /** Onde os arquivos ficam. O banco só entrega trabalho a quem guarda no R2. */
  armazenamento: "r2" | "local";
  /** Tem o arquivo de sessão do Swipe Offers (SWIPE_SESSAO). Só para ofertas. */
  sessaoSwipe: boolean;
}

/** Erro do PostgREST quando a função com esses argumentos não existe: a migração 0020 ainda não foi aplicada. */
export function funcaoNaoExiste(erro: unknown): boolean {
  const m = (erro as Error)?.message ?? "";
  return m.includes(": 404") && m.includes("PGRST202");
}
