import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Captura } from "../src/esquema.ts";
import { servir } from "./servidor.ts";

let srv: Awaited<ReturnType<typeof servir>>;
before(async () => { srv = await servir(); });
after(async () => { await srv.fechar(); });

function rodar(args: string[], limiteMs: number): Promise<{ codigo: number | null; saida: string; estourou: boolean }> {
  return new Promise((ok) => {
    const cli = join(import.meta.dirname, "..", "src", "cli.ts");
    const p = spawn(process.execPath, ["--import", "tsx", cli, ...args], { cwd: join(import.meta.dirname, "..") });
    let saida = ""; let estourou = false;
    p.stdout.on("data", (d) => (saida += d)); p.stderr.on("data", (d) => (saida += d));
    const t = setTimeout(() => { estourou = true; p.kill("SIGKILL"); }, limiteMs);
    p.on("close", (codigo) => { clearTimeout(t); ok({ codigo, saida, estourou }); });
  });
}

test("CLI termina com código 0 e grava captura.json válido (ramificado)", { timeout: 100_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "cli-"));
  const r = await rodar([`${srv.base}/ramificado/`, "--saida", dir], 90_000);
  assert.ok(!r.estourou, `CLI não terminou no tempo limite:\n${r.saida}`);
  assert.equal(r.codigo, 0, r.saida);
  assert.match(r.saida, /telas: 4 \| arestas: 6/);
  const c = Captura.parse(JSON.parse(await readFile(join(dir, "captura.json"), "utf8")));
  assert.equal(c.telas.length, 4);
  assert.equal(c.grafo.arestas.length, 6);
  assert.equal(c.grafo.nos.filter((n) => n.tipo === "checkout").length, 0);
});

test("CLI sem argumentos sai com código 1 e mostra o uso", { timeout: 30_000 }, async () => {
  const r = await rodar([], 20_000);
  assert.equal(r.codigo, 1);
  assert.match(r.saida, /uso:/);
});

test("CLI com URL inalcançável falha com código 1 (não trava)", { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "cli-"));
  const r = await rodar(["http://127.0.0.1:1/", "--saida", dir], 50_000);
  assert.ok(!r.estourou, r.saida);
  assert.equal(r.codigo, 1);
});
