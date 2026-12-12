import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Armazenamento } from "../fila/armazenamento.ts";
import { lerConteudo, tituloDoPublico, type ArquivoOrigem } from "./conteudo.ts";
import { MOTIVO_SESSAO_EXPIRADA, type OfertaPega, type RepositorioOfertas } from "./repositorio.ts";

/** O Swipe Offers pediu login de novo (redirecionou para /login ou respondeu 401/403). */
export class SessaoExpirada extends Error {
  constructor(msg = "Sessão do Swipe Offers expirada") { super(msg); this.name = "SessaoExpirada"; }
}

/**
 * O que o coletor precisa do navegador. Em produção é o Playwright com a sessão salva (`navegador.ts`);
 * nos testes é um falso. `baixar` herda a sessão do navegador.
 */
export interface Navegador {
  /** Abre a página da oferta, intercepta `/content` e `/publico`. Lança `SessaoExpirada`. */
  abrirOferta(urlPagina: string, fonteId: string): Promise<{ conteudo: unknown; publico: unknown | null }>;
  /** Lança `SessaoExpirada` em 401/403; outro erro vira falha só desse arquivo. */
  baixar(url: string): Promise<Uint8Array>;
  fechar(): Promise<void>;
}

export interface OpcoesColeta {
  oferta: OfertaPega;
  repo: RepositorioOfertas;
  armazenamento: Armazenamento;
  criarNavegador: () => Promise<Navegador>;
  /** Pausa entre downloads (ritmo humano: 1 a 3 s). Troque por algo instantâneo nos testes. */
  pausa?: () => Promise<void>;
  /** Cancelamento já detectado pelo worker (além da checagem no banco a cada arquivo). */
  sinal?: AbortSignal;
  log?: (msg: string) => void;
}

export type ResultadoColeta = "pronta" | "parou" | "falhou" | "cancelada";

export const pausaHumana = (minMs = 1000, maxMs = 3000) => () =>
  new Promise<void>((ok) => setTimeout(ok, minMs + Math.random() * (maxMs - minMs)));

const msgDe = (e: unknown) => ((e as Error)?.message ?? String(e)).split("\n")[0].slice(0, 300);

/** Coleta uma oferta já pega pelo worker. Nunca lança por erro de coleta: grava o estado no repositório. */
export async function coletarOferta(o: OpcoesColeta): Promise<ResultadoColeta> {
  const { oferta, repo } = o;
  const log = o.log ?? (() => {});
  const pausa = o.pausa ?? pausaHumana();
  const cancelada = async () => !!o.sinal?.aborted || (await repo.estaCancelada(oferta.id));
  const avisos: string[] = [];
  let navegador: Navegador | null = null;
  let tmp: string | null = null;
  try {
    // 1. Abrir a oferta com a sessão salva.
    await repo.progresso(oferta.id, { passo: "abrir" });
    navegador = await o.criarNavegador();
    const { conteudo: bruto, publico } = await navegador.abrirOferta(oferta.url, oferta.fonteId);
    if (await cancelada()) return "cancelada";

    // 2. Ler a lista de arquivos e links.
    const { links, arquivos } = lerConteudo(bruto);
    await repo.salvarConteudo(oferta.id, { titulo: tituloDoPublico(publico), links, publico });
    await repo.progresso(oferta.id, { passo: "baixar", arquivosTotal: arquivos.length, arquivosFeitos: 0, bytesBaixados: 0 });
    await repo.batimento(oferta.id);

    // 3. Baixar os arquivos, um por vez, pelo contexto do navegador (herda a sessão).
    tmp = await mkdtemp(join(tmpdir(), "oferta-"));
    let feitos = 0, falhas = 0, bytesTotal = 0, ok = 0;
    for (const [i, arq] of arquivos.entries()) {
      if (await cancelada()) return "cancelada";
      if (i > 0) await pausa();
      const r = await baixarUm(navegador, o.armazenamento, oferta.id, arq, tmp);
      if (r.sessaoExpirada) throw new SessaoExpirada();
      if (r.gravado.status === "ok") { ok++; bytesTotal += r.gravado.bytes; } else { falhas++; log(`arquivo ${arq.pasta}/${arq.nome} falhou: ${r.gravado.erro}`); }
      await repo.registrarArquivo(oferta.id, r.gravado);
      feitos++;
      await repo.progresso(oferta.id, { passo: "baixar", arquivosFeitos: feitos, arquivosTotal: arquivos.length, bytesBaixados: bytesTotal });
      await repo.batimento(oferta.id);
    }
    if (falhas) avisos.push(`${falhas} de ${arquivos.length} arquivos não baixaram`);
    if (arquivos.length > 0 && ok === 0) {
      await repo.falhar(oferta.id, "Nenhum arquivo foi baixado");
      return "falhou";
    }
    if (await cancelada()) return "cancelada";

    // 4. Mandar o funil limpo para a captura de quiz.
    let capturaId: string | null = null;
    if (links.funilUrl) {
      await repo.progresso(oferta.id, { passo: "captura", arquivosFeitos: feitos, arquivosTotal: arquivos.length, bytesBaixados: bytesTotal });
      capturaId = await repo.enfileirarCaptura(oferta.id, links.funilUrl);
    } else avisos.push("A oferta não tem link de funil; o quiz não foi capturado");

    // 5. Salvar a ficha.
    await repo.progresso(oferta.id, { passo: "salvar", arquivosFeitos: feitos, arquivosTotal: arquivos.length, bytesBaixados: bytesTotal });
    await repo.concluir(oferta.id, { capturaId, totalBytes: bytesTotal, avisos });
    return "pronta";
  } catch (e) {
    if (e instanceof SessaoExpirada) {
      log(`oferta ${oferta.id}: sessão expirada`);
      await repo.parar(oferta.id, MOTIVO_SESSAO_EXPIRADA);
      return "parou";
    }
    if (await cancelada().catch(() => false)) return "cancelada";
    log(`oferta ${oferta.id} falhou: ${msgDe(e)}`);
    await repo.falhar(oferta.id, msgDe(e));
    return "falhou";
  } finally {
    await navegador?.fechar().catch(() => {});
    if (tmp) await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

async function baixarUm(nav: Navegador, arm: Armazenamento, ofertaId: string, a: ArquivoOrigem, tmp: string) {
  const base = { pasta: a.pasta, nome: a.nome, tipo: a.tipo, urlOrigem: a.urlOrigem, preview: a.preview };
  try {
    const corpo = await nav.baixar(a.urlDownload);
    const local = join(tmp, "arquivo.tmp");
    await writeFile(local, corpo);
    // Guarda a chave (estável), não o que `guardar` devolve (caminho local hoje, URL do R2 depois).
    const chave = `ofertas/${ofertaId}/${a.pasta}/${a.nome}`;
    await arm.guardar(chave, local);
    return { sessaoExpirada: false, gravado: { ...base, bytes: corpo.byteLength, chaveArmazenamento: chave, status: "ok" as const, erro: null } };
  } catch (e) {
    if (e instanceof SessaoExpirada) return { sessaoExpirada: true, gravado: { ...base, bytes: 0, chaveArmazenamento: null, status: "falhou" as const, erro: msgDe(e) } };
    return { sessaoExpirada: false, gravado: { ...base, bytes: 0, chaveArmazenamento: null, status: "falhou" as const, erro: msgDe(e) } };
  }
}
