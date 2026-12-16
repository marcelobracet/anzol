import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { abrirNavegadorSwipe } from "../ofertas/navegador.ts";
import { RepositorioOfertasSupabase } from "../ofertas/supabase.ts";
import { ArmazenamentoLocal, ArmazenamentoR2, configR2DoAmbiente } from "./armazenamento.ts";
import { VERSAO_WORKER, type Capacidades } from "./capacidades.ts";
import { RepositorioSupabase } from "./supabase.ts";
import { rodarWorker } from "./worker.ts";

const url = process.env.SUPABASE_URL;
const chave = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !chave) {
  console.error("faltam SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}
const nome = process.env.WORKER_NOME || hostname();
const pasta = process.env.ARMAZENAMENTO_DIR || join(tmpdir(), "anzol-captura-arquivos");

const r2 = configR2DoAmbiente();
const armazenamento = r2 ? new ArmazenamentoR2(r2) : new ArmazenamentoLocal(pasta);
console.log(`[${nome}] armazenamento: ${r2 ? `R2 (bucket ${r2.bucket})` : `local (${pasta})`}`);

const sessaoArquivo = process.env.SWIPE_SESSAO;
const cap: Capacidades = { versao: VERSAO_WORKER, armazenamento: r2 ? "r2" : "local", sessaoSwipe: Boolean(sessaoArquivo) };
if (!r2) console.log(`[${nome}] sem R2: o banco não entrega capturas nem ofertas a este worker`);

// 1º sinal: termina a captura em andamento e sai. 2º sinal: sai já; o pedido fica `capturando`
// e volta à fila pelo `devolverTravadas` de outro worker.
const parar = new AbortController();
const aoSinal = (s: string) => {
  if (parar.signal.aborted) { console.error(`[${nome}] ${s} de novo: saindo agora`); process.exit(1); }
  console.log(`[${nome}] ${s}: terminando a captura atual e saindo`);
  parar.abort();
};
process.on("SIGTERM", () => aoSinal("SIGTERM"));
process.on("SIGINT", () => aoSinal("SIGINT"));

// Coleta de ofertas do Swipe Offers: só liga com SWIPE_SESSAO (arquivo salvo por `npm run swipe:login`).
const ofertas = sessaoArquivo
  ? { repo: new RepositorioOfertasSupabase(url, chave, fetch, cap), sessaoArquivo, criarNavegador: () => abrirNavegadorSwipe({ sessaoArquivo }) }
  : undefined;
if (!ofertas) console.log(`[${nome}] SWIPE_SESSAO não definida: este worker não coleta ofertas`);

await rodarWorker({
  nome, repo: new RepositorioSupabase(url, chave, fetch, cap), armazenamento, parar: parar.signal, ofertas,
  log: (m) => console.log(`${new Date().toISOString()} ${m}`),
});
process.exit(0);
