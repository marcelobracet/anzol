import { mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capturar as capturarReal, CapturaCancelada } from "../capturar.ts";
import { processarOfertaUm, vigiaSessao, type OpcoesOfertas } from "../ofertas/worker.ts";
import type { Armazenamento } from "./armazenamento.ts";
import type { Pedido, RepositorioCapturas } from "./repositorio.ts";

export interface OpcoesWorker {
  nome: string;
  repo: RepositorioCapturas;
  armazenamento: Armazenamento;
  /** Encerra o loop: a captura em andamento termina antes (ver README). */
  parar?: AbortSignal;
  /** Troca de `capturar`, só para testes. */
  capturar?: typeof capturarReal;
  /** Sem batimento por mais que isso, o pedido é considerado travado. */
  travadaMs?: number;
  maxTentativas?: number;
  /** Intervalo do batimento enquanto uma tela demora (além do batimento a cada tela). */
  batimentoMs?: number;
  /** Intervalo mínimo entre chamadas de `devolverTravadas`. */
  devolverACadaMs?: number;
  esperaMinMs?: number;
  esperaMaxMs?: number;
  /** Coleta de ofertas do Swipe Offers no mesmo worker (uma coisa por vez, mesmo limite de memória). */
  ofertas?: OpcoesOfertas;
  /** Sai quando a fila esvazia, em vez de esperar (testes e execução avulsa). */
  sairQuandoVazia?: boolean;
  log?: (msg: string) => void;
}

const LIMITE_ATINGIDO = /^Limite de \d+ (telas|caminhos) atingido/;

const existe = (p: string) => stat(p).then(() => true, () => false);

/** Pega um pedido e captura. Devolve `false` se a fila estava vazia. */
export async function processarUm(o: OpcoesWorker): Promise<boolean> {
  const log = o.log ?? (() => {});
  const cap = o.capturar ?? capturarReal;
  const pedido: Pedido | null = await o.repo.pegarProximo(o.nome);
  if (!pedido) return false;
  const { id } = pedido;
  log(`[${o.nome}] pegou ${id} (${pedido.url}), tentativa ${pedido.tentativas}`);

  const saida = await mkdtemp(join(tmpdir(), "captura-fila-"));
  const cancelamento = new AbortController();
  // Batimento + checagem de cancelamento; falha de rede aqui não derruba a captura.
  const bater = async () => {
    try {
      await o.repo.batimento(id);
      if (await o.repo.estaCancelada(id)) cancelamento.abort();
    } catch (e) { log(`[${o.nome}] batimento de ${id} falhou: ${(e as Error).message}`); }
  };
  const timer = setInterval(bater, o.batimentoMs ?? 30_000);

  try {
    const r = await cap({
      url: pedido.url, saida, ...pedido.limites, sinal: cancelamento.signal,
      aoCapturarTela: async (tela, indice) => {
        const printLocal = tela.print ? join(saida, tela.print) : null;
        const printUrl = printLocal && (await existe(printLocal)) ? await o.armazenamento.guardar(`capturas/${id}/${tela.print}`, printLocal) : null;
        await o.repo.registrarTela(id, indice, { dados: tela, printUrl });
        await bater();
      },
    });
    // Mídias, definição do funil e o captura.json completo (grafo, mídias, cores...).
    const arquivos = [...r.midias.flatMap((m) => (m.arquivo ? [m.arquivo] : [])), ...(r.fonte ? [r.fonte.arquivo] : []), "captura.json"];
    let capturaJson = "";
    for (const arq of arquivos) {
      const destino = await o.armazenamento.guardar(`capturas/${id}/${arq}`, join(saida, arq));
      if (arq === "captura.json") capturaJson = destino;
    }
    await o.repo.concluir(id, {
      status: r.avisos.some((a) => LIMITE_ATINGIDO.test(a)) ? "parou_no_limite" : "pronta",
      avisos: r.avisos,
      contagens: { telas: r.telas.length, arestas: r.grafo.arestas.length, midias: r.midias.length, capturaJson },
      captura: r,
    });
    log(`[${o.nome}] concluiu ${id}: ${r.telas.length} telas`);
  } catch (e) {
    if (e instanceof CapturaCancelada || cancelamento.signal.aborted) {
      log(`[${o.nome}] ${id} cancelada`); // o status `cancelada` já está no banco
    } else {
      const msg = (e as Error).message.split("\n")[0];
      log(`[${o.nome}] ${id} falhou: ${msg}`);
      await o.repo.falhar(id, msg);
    }
  } finally {
    clearInterval(timer);
    await rm(saida, { recursive: true, force: true }).catch(() => {});
  }
  return true;
}

function dormir(ms: number, sinal?: AbortSignal): Promise<void> {
  return new Promise((ok) => {
    if (sinal?.aborted) return ok();
    const t = setTimeout(fim, ms);
    function fim() { clearTimeout(t); sinal?.removeEventListener("abort", fim); ok(); }
    sinal?.addEventListener("abort", fim, { once: true });
  });
}

/** Loop do worker: uma captura por vez; backoff exponencial quando a fila está vazia. */
export async function rodarWorker(o: OpcoesWorker): Promise<void> {
  const log = o.log ?? (() => {});
  const min = o.esperaMinMs ?? 1000;
  const max = o.esperaMaxMs ?? 15_000;
  let espera = min;
  let ultimaDevolucao = 0;
  const vigiar = o.ofertas ? vigiaSessao(o.ofertas.repo, o.ofertas.sessaoArquivo, log) : null;
  log(`[${o.nome}] worker no ar`);
  while (!o.parar?.aborted) {
    try {
      if (Date.now() - ultimaDevolucao >= (o.devolverACadaMs ?? 30_000)) {
        const d = await o.repo.devolverTravadas(o.travadaMs ?? 180_000, o.maxTentativas ?? 2);
        ultimaDevolucao = Date.now();
        if (d.devolvidas || d.falhadas) log(`[${o.nome}] travadas: ${d.devolvidas} devolvidas à fila, ${d.falhadas} falharam`);
        if (o.ofertas) {
          const t = await o.ofertas.repo.devolverTravadas(o.travadaMs ?? 180_000, o.maxTentativas ?? 2);
          if (t.devolvidas || t.falhadas) log(`[${o.nome}] ofertas travadas: ${t.devolvidas} devolvidas à fila, ${t.falhadas} falharam`);
        }
      }
      await vigiar?.();
      if (await processarUm(o)) { espera = min; continue; }
      if (o.ofertas && (await processarOfertaUm({ ...o.ofertas, nome: o.nome, armazenamento: o.armazenamento, parar: o.parar, log: o.log }))) { espera = min; continue; }
      if (o.sairQuandoVazia) break;
    } catch (e) {
      log(`[${o.nome}] erro no loop: ${(e as Error).message}`);
    }
    await dormir(espera, o.parar);
    espera = Math.min(espera * 2, max);
  }
  log(`[${o.nome}] worker encerrado`);
}
