import { emAndamento } from "@/features/importacao/apresentacao";
import type { FilaCapturas } from "@/features/importacao/fila";
import { IDIOMA_PADRAO, LIMITES_PADRAO, validarLinkFunil, type PedidoCaptura } from "@/features/importacao/link";
import type { Result } from "@/features/quiz/types";
import type { OfertaRepository } from "./repository";

export type CapturarDeNovoDeps = {
  ofertas: Pick<OfertaRepository, "buscar" | "vincularCaptura">;
  fila: Pick<FilaCapturas, "buscar" | "enfileirar" | "cancelar">;
};

/**
 * "Capturar de novo" na ficha da oferta: cria uma captura nova na fila (mesmo link, idioma e limites da
 * anterior) e aponta a oferta para ela. A captura antiga continua no banco. Se já há uma na fila ou
 * andando, devolve essa em vez de criar outra; se dois cliques chegam juntos, a que perde é cancelada.
 */
export async function capturarDeNovo(deps: CapturarDeNovoDeps, ofertaId: string, criadoPor: string): Promise<Result<{ capturaId: string; jaEmAndamento: boolean }>> {
  const oferta = await deps.ofertas.buscar(ofertaId);
  if (!oferta) return { success: false, error: "Oferta não encontrada" };
  const anterior = oferta.captura?.id ?? null;
  const linhaAnterior = anterior ? await deps.fila.buscar(anterior) : null;
  if (anterior && linhaAnterior && emAndamento(linhaAnterior.status)) return { success: true, data: { capturaId: anterior, jaEmAndamento: true } };

  let pedido: PedidoCaptura;
  if (linhaAnterior) {
    pedido = {
      url: linhaAnterior.url, idioma: linhaAnterior.idioma ?? IDIOMA_PADRAO, nomeInterno: linhaAnterior.nomeInterno,
      limites: { ...LIMITES_PADRAO, ...definidos(linhaAnterior.limites) },
    };
  } else {
    const url = validarLinkFunil(oferta.links.funilUrl);
    if (!url.success) return { success: false, error: "Esta oferta não tem link de funil para capturar" };
    pedido = { url: url.data, idioma: IDIOMA_PADRAO, nomeInterno: oferta.titulo, limites: { ...LIMITES_PADRAO } };
  }

  const novo = await deps.fila.enfileirar(pedido, criadoPor);
  if (await deps.ofertas.vincularCaptura(ofertaId, novo, anterior)) return { success: true, data: { capturaId: novo, jaEmAndamento: false } };
  // Outro clique chegou primeiro: some com a nossa e devolve a que ficou vinculada.
  await deps.fila.cancelar(novo);
  const depois = await deps.ofertas.buscar(ofertaId);
  return { success: true, data: { capturaId: depois?.captura?.id ?? novo, jaEmAndamento: true } };
}

const definidos = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
