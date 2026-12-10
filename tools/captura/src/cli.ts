import { parseArgs } from "node:util";
import { capturar } from "./capturar.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    saida: { type: "string" },
    "max-telas": { type: "string" },
    "max-caminhos": { type: "string" },
    "max-arquivo-mb": { type: "string" },
    visivel: { type: "boolean" },
  },
});
const url = positionals[0];
if (!url || !values.saida) {
  console.error("uso: tsx src/cli.ts <url> --saida <pasta> [--max-telas N] [--max-caminhos N] [--max-arquivo-mb N] [--visivel]");
  process.exit(1);
}
const num = (v?: string) => (v === undefined ? undefined : Number(v));
try {
  const r = await capturar({ url, saida: values.saida, maxTelas: num(values["max-telas"]), maxCaminhos: num(values["max-caminhos"]), maxArquivoMb: num(values["max-arquivo-mb"]), visivel: values.visivel });
  console.log(`telas: ${r.telas.length} | arestas: ${r.grafo.arestas.length} | mídias: ${r.midias.length} | avisos: ${r.avisos.length} | idioma: ${r.idioma.detectado}`);
  process.exit(0); // garante o fim mesmo com algum recurso pendente
} catch (e) {
  console.error(`erro: ${(e as Error).message.split("\n")[0]}`);
  process.exit(1);
}
