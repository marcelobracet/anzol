import { stat } from "node:fs/promises";
import type { Armazenamento } from "../fila/armazenamento.ts";
import { coletarOferta, pausaHumana, type Navegador } from "./coletar.ts";
import type { RepositorioOfertas } from "./repositorio.ts";

/** O que o worker precisa para também coletar ofertas (opcional em `OpcoesWorker`). */
export interface OpcoesOfertas {
  repo: RepositorioOfertas;
  criarNavegador: () => Promise<Navegador>;
  /** Arquivo de sessão (SWIPE_SESSAO). Quando ele muda, as ofertas paradas por sessão expirada voltam à fila. */
  sessaoArquivo?: string;
  pausa?: () => Promise<void>;
  batimentoMs?: number;
}

/** Pega uma oferta e coleta. Devolve `false` se não havia nenhuma na fila. */
export async function processarOfertaUm(o: { nome: string; armazenamento: Armazenamento; parar?: AbortSignal; log?: (m: string) => void } & OpcoesOfertas): Promise<boolean> {
  const log = o.log ?? (() => {});
  const oferta = await o.repo.pegarProxima(o.nome);
  if (!oferta) return false;
  log(`[${o.nome}] pegou oferta ${oferta.id} (${oferta.url}), tentativa ${oferta.tentativas}`);

  const cancelamento = new AbortController();
  // Um download grande pode passar de 3 min sem terminar: o batimento não pode depender dele.
  const bater = async () => {
    try {
      await o.repo.batimento(oferta.id);
      if (await o.repo.estaCancelada(oferta.id)) cancelamento.abort();
    } catch (e) { log(`[${o.nome}] batimento da oferta ${oferta.id} falhou: ${(e as Error).message}`); }
  };
  const timer = setInterval(bater, o.batimentoMs ?? 30_000);
  try {
    const r = await coletarOferta({
      oferta, repo: o.repo, armazenamento: o.armazenamento, criarNavegador: o.criarNavegador,
      pausa: o.pausa ?? pausaHumana(), sinal: cancelamento.signal, log: (m) => log(`[${o.nome}] ${m}`),
    });
    log(`[${o.nome}] oferta ${oferta.id}: ${r}`);
  } finally {
    clearInterval(timer);
  }
  return true;
}

/** Devolve a fila as ofertas paradas por sessão expirada quando o arquivo de sessão foi trocado. */
export function vigiaSessao(repo: RepositorioOfertas, arquivo: string | undefined, log: (m: string) => void) {
  let visto: number | null = null;
  return async () => {
    if (!arquivo) return;
    const m = await stat(arquivo).then((s) => s.mtimeMs, () => null);
    if (m === null || m === visto) return;
    const primeira = visto === null;
    visto = m;
    const n = await repo.retomarParadasPorSessao();
    if (n) log(`${n} oferta(s) parada(s) por sessão expirada voltaram à fila${primeira ? "" : " (sessão nova)"}`);
  };
}
