import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ArmazenamentoLocal } from "../src/fila/armazenamento.ts";
import { coletarOferta, SessaoExpirada, type Navegador } from "../src/ofertas/coletar.ts";
import { ConteudoInvalido, lerConteudo, tituloDoPublico } from "../src/ofertas/conteudo.ts";
import { RepositorioOfertasEmMemoria } from "../src/ofertas/em-memoria.ts";
import { idDoSwipe, limparFunilUrl, nomeDoArquivo, tirarK } from "../src/ofertas/limpar.ts";
import { RepositorioOfertasSupabase } from "../src/ofertas/supabase.ts";
import { processarOfertaUm } from "../src/ofertas/worker.ts";

const fixture = JSON.parse(await readFile(new URL("./dados/swipe-content.json", import.meta.url), "utf8"));

describe("limpeza de URL", () => {
  test("funil: tira utm_*, fbclid, sw, site_source_name, placement, step e {{macros}}; mantém o resto", () => {
    const limpa = limparFunilUrl(fixture.content.funnelUrl);
    assert.equal(limpa, "https://quiz.exemplo.com/quiz?variant=emailtraf&ref=parceiro");
    assert.equal(limparFunilUrl("https://x.com/q?a={{ad.name}}&b=1#topo"), "https://x.com/q?b=1");
    assert.equal(limparFunilUrl("não é url"), "não é url");
  });
  test("arquivo: nome é o último segmento decodificado; k sai da URL", () => {
    const u = "https://www.swipeoffers.com.br/api/arquivos/abc/AD%2001.mp4?k=segredo&tr=1";
    assert.equal(nomeDoArquivo(u), "AD 01.mp4");
    assert.equal(tirarK(u), "https://www.swipeoffers.com.br/api/arquivos/abc/AD%2001.mp4?tr=1");
  });
  test("idDoSwipe só aceita swipeoffers.com.br/swipe-files/<id>", () => {
    assert.equal(idDoSwipe("https://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a"), "i3XSKewZilY2oO7Uio5a");
    assert.equal(idDoSwipe("https://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a/"), "i3XSKewZilY2oO7Uio5a");
    assert.equal(idDoSwipe("http://www.swipeoffers.com.br/swipe-files/i3XSKewZilY2oO7Uio5a"), null);
    assert.equal(idDoSwipe("https://swipeoffers.com.br.evil.com/swipe-files/i3XSKewZilY2oO7Uio5a"), null);
    assert.equal(idDoSwipe("https://www.swipeoffers.com.br/outra/i3XSKewZilY2oO7Uio5a"), null);
    assert.equal(idDoSwipe("lixo"), null);
  });
});

describe("parse do content", () => {
  test("links limpos, pastas, nomes, previews e URL de origem sem k", () => {
    const c = lerConteudo(fixture);
    assert.equal(c.links.funilUrl, "https://quiz.exemplo.com/quiz?variant=emailtraf&ref=parceiro");
    assert.match(c.links.funilUrlOriginal ?? "", /utm_source/);
    assert.equal(c.links.contentUrl, null); // "" vira nulo
    assert.equal(c.links.libraryPageId, "102220692031412");
    assert.deepEqual(c.arquivos.map((a) => `${a.pasta}/${a.nome}`), ["ADS/AD 01.mp4", "ADS/AD 02.jpg", "ADS/AD 02 (2).jpg", "FUNIL/Roteiro.pdf"]);
    assert.deepEqual(c.arquivos.map((a) => a.tipo), ["video", "imagem", "imagem", "documento"]);
    assert.ok(c.arquivos.every((a) => !a.urlOrigem.includes("SEGREDO") && !/[?&]k=/.test(a.urlOrigem)));
    assert.ok(c.arquivos[0].urlDownload.includes("k=SEGREDO1"));
    assert.deepEqual(c.arquivos[0].preview, { poster: "https://cdn.exemplo.com/p1.jpg", gif: null, thumb: null });
    assert.equal(c.arquivos[1].preview?.thumb, "https://cdn.exemplo.com/t2.jpg");
    assert.equal(c.arquivos[3].preview, null);
  });
  test("sem content é erro; pasta fora do formato é ignorada; título do /publico é opcional", () => {
    assert.throws(() => lerConteudo({}), ConteudoInvalido);
    assert.deepEqual(lerConteudo({ content: { folders: { X: "nada" } } }).arquivos, []);
    assert.equal(tituloDoPublico({ swipe: { title: "Mimika · Yoga Facial" } }), "Mimika · Yoga Facial");
    assert.equal(tituloDoPublico({ qualquer: 1 }), null);
    assert.equal(tituloDoPublico(null), null);
  });
});

/** Navegador falso: devolve o fixture e arquivos de mentira; `falhas` lista nomes que dão erro. */
function falso(o: { sessaoExpirada?: boolean; expiraNoArquivo?: string; falhas?: string[]; conteudo?: unknown } = {}): Navegador & { baixados: string[]; fechou: boolean } {
  const n = { baixados: [] as string[], fechou: false };
  return Object.assign(n, {
    async abrirOferta() {
      if (o.sessaoExpirada) throw new SessaoExpirada();
      return { conteudo: o.conteudo ?? fixture, publico: { title: "Oferta de Teste" } };
    },
    async baixar(url: string) {
      const nome = decodeURIComponent(new URL(url).pathname.split("/").pop()!);
      n.baixados.push(nome);
      if (o.expiraNoArquivo === nome) throw new SessaoExpirada();
      if (o.falhas?.includes(nome)) throw new Error("HTTP 500");
      return new TextEncoder().encode(`conteudo de ${nome}`);
    },
    async fechar() { n.fechou = true; },
  });
}
const armazenamento = async () => { const raiz = await mkdtemp(join(tmpdir(), "oferta-arq-")); return { raiz, arm: new ArmazenamentoLocal(raiz) }; };
const base = () => {
  const repo = new RepositorioOfertasEmMemoria();
  const id = repo.criar({ fonteId: "i3XSKewZilY2oO7Uio5a" });
  return { repo, id };
};

describe("coletar com navegador falso", () => {
  test("sucesso: baixa tudo, grava arquivos, enfileira a captura com o funil limpo e conclui", async () => {
    const { repo, id } = base();
    const { raiz, arm } = await armazenamento();
    const nav = falso();
    const oferta = (await repo.pegarProxima("w1"))!;
    const pausas: number[] = [];
    const r = await coletarOferta({ oferta, repo, armazenamento: arm, criarNavegador: async () => nav, pausa: async () => { pausas.push(1); } });
    assert.equal(r, "pronta");
    const l = repo.obter(id);
    assert.equal(l.status, "pronta");
    assert.equal(l.titulo, "Oferta de Teste");
    assert.equal(l.conteudo?.links.funilUrl, "https://quiz.exemplo.com/quiz?variant=emailtraf&ref=parceiro");
    assert.equal(repo.arquivos(id).length, 4);
    assert.ok(repo.arquivos(id).every((a) => a.status === "ok" && a.bytes > 0 && a.chaveArmazenamento?.startsWith(`ofertas/${id}/`)));
    assert.equal(await readFile(join(raiz, `ofertas/${id}/ADS/AD 01.mp4`), "utf8"), "conteudo de AD 01.mp4");
    assert.equal(repo.capturasEnfileiradas.length, 1);
    assert.equal(repo.capturasEnfileiradas[0].url, "https://quiz.exemplo.com/quiz?variant=emailtraf&ref=parceiro");
    assert.equal(l.capturaId, repo.capturasEnfileiradas[0].id);
    assert.equal(l.totalBytes, repo.arquivos(id).reduce((s, a) => s + a.bytes, 0));
    assert.equal(pausas.length, 3, "pausa entre downloads, não antes do primeiro");
    assert.equal(nav.fechou, true);
  });

  test("sessão expirada ao abrir: status parou com motivo sessao_expirada, nada baixado", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const nav = falso({ sessaoExpirada: true });
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => nav, pausa: async () => {} });
    assert.equal(r, "parou");
    assert.equal(repo.obter(id).status, "parou");
    assert.equal(repo.obter(id).motivo, "sessao_expirada");
    assert.equal(nav.baixados.length, 0);
    assert.equal(nav.fechou, true);
    // quando alguém entra de novo, a oferta volta para a fila
    assert.equal(await repo.retomarParadasPorSessao(), 1);
    assert.equal(repo.obter(id).status, "na_fila");
  });

  test("sessão expira no meio dos downloads: para, mantém o que já baixou e não enfileira captura", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => falso({ expiraNoArquivo: "AD 02.jpg" }), pausa: async () => {} });
    assert.equal(r, "parou");
    assert.equal(repo.obter(id).motivo, "sessao_expirada");
    assert.equal(repo.arquivos(id).length, 1);
    assert.equal(repo.capturasEnfileiradas.length, 0);
  });

  test("um arquivo que falha não derruba a coleta: fica registrado como falhou e vira aviso", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => falso({ falhas: ["Roteiro.pdf"] }), pausa: async () => {} });
    assert.equal(r, "pronta");
    const ruim = repo.arquivos(id).find((a) => a.nome === "Roteiro.pdf")!;
    assert.equal(ruim.status, "falhou");
    assert.equal(ruim.erro, "HTTP 500");
    assert.equal(ruim.chaveArmazenamento, null);
    assert.deepEqual(repo.obter(id).avisos, ["1 de 4 arquivos não baixaram"]);
    assert.equal(repo.capturasEnfileiradas.length, 1);
  });

  test("todos os arquivos falham: oferta falhou", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const todos = ["AD 01.mp4", "AD 02.jpg", "AD 02 (2).jpg", "Roteiro.pdf"];
    // o falso baixa pelo nome da URL; os dois "AD 02.jpg" têm o mesmo nome no path
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => falso({ falhas: [...todos, "AD 02.jpg"] }), pausa: async () => {} });
    assert.equal(r, "falhou");
    assert.equal(repo.obter(id).status, "falhou");
  });

  test("content inválido: oferta falhou com motivo", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => falso({ conteudo: { erro: true } }), pausa: async () => {} });
    assert.equal(r, "falhou");
    assert.match(repo.obter(id).motivo ?? "", /content/);
  });

  test("cancelar durante a coleta interrompe e mantém cancelada", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const nav = falso();
    const original = nav.baixar.bind(nav);
    nav.baixar = async (u) => { const r = await original(u); repo.cancelar(id); return r; };
    const r = await coletarOferta({ oferta: (await repo.pegarProxima("w1"))!, repo, armazenamento: arm, criarNavegador: async () => nav, pausa: async () => {} });
    assert.equal(r, "cancelada");
    assert.equal(repo.obter(id).status, "cancelada");
    assert.equal(nav.baixados.length, 1);
    assert.equal(repo.capturasEnfileiradas.length, 0);
  });

  test("processarOfertaUm: fila vazia devolve false; com oferta, coleta", async () => {
    const { repo, id } = base();
    const { arm } = await armazenamento();
    const comum = { nome: "w1", armazenamento: arm, repo, criarNavegador: async () => falso(), pausa: async () => {} };
    assert.equal(await processarOfertaUm(comum), true);
    assert.equal(repo.obter(id).status, "pronta");
    assert.equal(await processarOfertaUm(comum), false);
  });
});

describe("repositório Supabase de ofertas (fetch simulado)", () => {
  test("não grava o parâmetro k e usa as funções SQL", async () => {
    const chamadas: { url: string; init: RequestInit }[] = [];
    const http = (async (url: string, init: RequestInit) => {
      chamadas.push({ url, init });
      if (url.includes("rpc/pegar_proxima_oferta")) return new Response(JSON.stringify([{ id: "o1", fonte: "swipeoffers", fonte_id: "abc", url: "https://u/", tentativas: 1 }]));
      if (url.endsWith("/capturas")) return new Response(JSON.stringify([{ id: "c1" }]));
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const repo = new RepositorioOfertasSupabase("https://p.supabase.co/", "chave", http);
    assert.deepEqual(await repo.pegarProxima("w1"), { id: "o1", fonte: "swipeoffers", fonteId: "abc", url: "https://u/", tentativas: 1 });
    const c = lerConteudo(fixture);
    await repo.registrarArquivo("o1", { ...c.arquivos[0], bytes: 5, chaveArmazenamento: "k", status: "ok", erro: null });
    assert.equal(await repo.enfileirarCaptura("o1", "https://quiz/"), "c1");
    await repo.parar("o1", "sessao_expirada");
    const corpoArquivo = chamadas[1].init.body as string;
    assert.ok(!corpoArquivo.includes("SEGREDO"));
    assert.match(chamadas[1].url, /ofertas_arquivos\?on_conflict=oferta_id,pasta,nome$/);
    assert.match(chamadas[3].url, /ofertas\?id=eq\.o1&status=eq\.coletando$/);
    assert.deepEqual(JSON.parse(chamadas[3].init.body as string).motivo, "sessao_expirada");
  });
});
