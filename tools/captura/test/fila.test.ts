import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RepositorioEmMemoria } from "../src/fila/em-memoria.ts";
import { RepositorioSupabase } from "../src/fila/supabase.ts";
import { ArmazenamentoLocal } from "../src/fila/armazenamento.ts";
import { processarUm, rodarWorker } from "../src/fila/worker.ts";
import { servir } from "./servidor.ts";

let srv: Awaited<ReturnType<typeof servir>>;
before(async () => { srv = await servir(); });
after(async () => { await srv.fechar(); });
const armazenamento = async () => new ArmazenamentoLocal(await mkdtemp(join(tmpdir(), "fila-arq-")));

describe("repositório em memória", () => {
  test("pegarProximo é atômico: pedidos concorrentes nunca se repetem", async () => {
    const repo = new RepositorioEmMemoria();
    const ids = Array.from({ length: 5 }, (_, i) => repo.criar({ url: `http://x/${i}` }));
    const pegos = await Promise.all(Array.from({ length: 20 }, (_, i) => repo.pegarProximo(`w${i % 2}`)));
    const recebidos = pegos.filter((p) => p !== null).map((p) => p!.id);
    assert.equal(recebidos.length, 5);
    assert.deepEqual([...new Set(recebidos)].sort(), [...ids].sort());
    assert.ok(ids.every((id) => repo.obter(id).status === "capturando" && repo.obter(id).tentativas === 1));
  });

  test("travada volta à fila (sem as telas parciais) e na segunda vez vira falhou", async () => {
    let agora = 1_000_000;
    const repo = new RepositorioEmMemoria(() => agora);
    const id = repo.criar({ url: "http://x/" });
    await repo.pegarProximo("w1");
    await repo.registrarTela(id, 0, { dados: {} as never, printUrl: null });
    agora += 2 * 60_000; // ainda dentro dos 3 min
    assert.deepEqual(await repo.devolverTravadas(180_000, 2), { devolvidas: 0, falhadas: 0 });
    await repo.batimento(id);
    agora += 4 * 60_000;
    assert.deepEqual(await repo.devolverTravadas(180_000, 2), { devolvidas: 1, falhadas: 0 });
    assert.equal(repo.obter(id).status, "na_fila");
    assert.equal(repo.telas(id).length, 0);
    const de_novo = await repo.pegarProximo("w2");
    assert.equal(de_novo?.id, id);
    assert.equal(de_novo?.tentativas, 2);
    agora += 4 * 60_000;
    assert.deepEqual(await repo.devolverTravadas(180_000, 2), { devolvidas: 0, falhadas: 1 });
    assert.equal(repo.obter(id).status, "falhou");
    assert.equal(await repo.pegarProximo("w3"), null);
  });

  test("concluir e falhar não pisam em captura cancelada", async () => {
    const repo = new RepositorioEmMemoria();
    const id = repo.criar({ url: "http://x/" });
    await repo.pegarProximo("w1");
    repo.cancelar(id);
    await repo.concluir(id, { status: "pronta", avisos: [], contagens: {} });
    await repo.falhar(id, "x");
    assert.equal(repo.obter(id).status, "cancelada");
  });
});

describe("repositório Supabase (fetch simulado)", () => {
  test("monta as chamadas REST/RPC com a service key", async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const resposta: Record<string, unknown> = {
      "rpc/pegar_proxima_captura": [{ id: "abc", url: "http://q/", idioma: null, nome_interno: "Quiz", limites: { maxTelas: 3 }, tentativas: 1 }],
      "rpc/devolver_capturas_travadas": [{ devolvidas: 2, falhadas: 1 }],
    };
    const http = (async (url: string, init: RequestInit) => {
      chamadas.push({ url, init });
      const corpo = Object.entries(resposta).find(([k]) => url.includes(k))?.[1];
      return corpo === undefined ? new Response(null, { status: 204 }) : new Response(JSON.stringify(corpo), { status: 200 });
    }) as typeof fetch;
    const repo = new RepositorioSupabase("https://p.supabase.co/", "chave-servico", http);
    const p = await repo.pegarProximo("w1");
    assert.deepEqual(p, { id: "abc", url: "http://q/", idioma: null, nomeInterno: "Quiz", limites: { maxTelas: 3 }, tentativas: 1 });
    assert.deepEqual(await repo.devolverTravadas(180_000, 2), { devolvidas: 2, falhadas: 1 });
    await repo.concluir("abc", { status: "pronta", avisos: [], contagens: {} });
    assert.equal(chamadas[0].url, "https://p.supabase.co/rest/v1/rpc/pegar_proxima_captura");
    assert.deepEqual(JSON.parse(chamadas[0].init.body as string), { p_worker: "w1" });
    assert.deepEqual(JSON.parse(chamadas[1].init.body as string), { p_limite: "180 seconds", p_max: 2 });
    assert.match(chamadas[2].url, /capturas\?id=eq\.abc&status=eq\.capturando$/);
    assert.equal((chamadas[2].init.headers as Record<string, string>).apikey, "chave-servico");
  });
});

describe("worker com navegador real contra fixtures", { timeout: 180_000 }, () => {
  test("dois workers concorrentes: cada pedido é capturado uma vez, telas em ordem, pedido fica pronta", async () => {
    const repo = new RepositorioEmMemoria();
    const arq = await armazenamento();
    const ids = [
      repo.criar({ url: `${srv.base}/ramificado/` }),
      repo.criar({ url: `${srv.base}/linear/` }),
      repo.criar({ url: `${srv.base}/json/` }),
    ];
    const donos = new Map<string, string[]>();
    const comum = { repo, armazenamento: arq, sairQuandoVazia: true, esperaMinMs: 10 };
    const original = repo.pegarProximo.bind(repo);
    repo.pegarProximo = async (w) => { const p = await original(w); if (p) donos.set(p.id, [...(donos.get(p.id) ?? []), w]); return p; };
    await Promise.all([rodarWorker({ ...comum, nome: "A" }), rodarWorker({ ...comum, nome: "B" })]);

    for (const id of ids) {
      assert.equal(donos.get(id)?.length, 1, "pedido pego mais de uma vez");
      const l = repo.obter(id);
      assert.equal(l.status, "pronta");
      assert.equal(l.tentativas, 1);
    }
    const ramificado = repo.obter(ids[0]);
    assert.equal(ramificado.contagens.telas, 4); // para no formulário de dados pessoais
    const telas = repo.telas(ids[0]);
    assert.deepEqual(telas.map((t) => t.ordem), [0, 1, 2, 3]);
    assert.equal(telas[0].tela.dados.textos[0], "Qual seu objetivo?"); // a inicial é a primeira
    assert.ok(telas.every((t) => t.tela.printUrl?.endsWith(".png")));
    const json = JSON.parse(await readFile(ramificado.contagens.capturaJson as string, "utf8"));
    assert.equal(json.telas.length, 4);
    assert.deepEqual(telas.map((t) => t.tela.dados.id), json.telas.map((t: { id: string }) => t.id));
    assert.deepEqual(ramificado.resultado, json); // o app lê daqui, não do disco
  });

  test("cancelamento durante a captura para o navegador e mantém o status cancelada", async () => {
    const repo = new RepositorioEmMemoria();
    const id = repo.criar({ url: `${srv.base}/ramificado/` });
    const original = repo.registrarTela.bind(repo);
    repo.registrarTela = async (i, indice, tela) => { await original(i, indice, tela); if (indice === 0) repo.cancelar(i); };
    assert.equal(await processarUm({ nome: "A", repo, armazenamento: await armazenamento() }), true);
    assert.equal(repo.obter(id).status, "cancelada");
    assert.ok(repo.telas(id).length < 5, "continuou capturando depois de cancelada");
  });

  test("erro na captura marca falhou", async () => {
    const repo = new RepositorioEmMemoria();
    const id = repo.criar({ url: "http://127.0.0.1:1/" }); // porta fechada
    await processarUm({ nome: "A", repo, armazenamento: await armazenamento() });
    assert.equal(repo.obter(id).status, "falhou");
    assert.ok(repo.obter(id).erro);
  });
});
