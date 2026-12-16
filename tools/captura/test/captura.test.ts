import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capturar } from "../src/capturar.ts";
import { Captura } from "../src/esquema.ts";
import { servir } from "./servidor.ts";
import { acharEtapas, detectarDefinicao } from "../src/fonte.ts";
import { limparJson, ehCheckout, limparUrl } from "../src/sanitizar.ts";
import { classificar } from "../src/midias.ts";

let srv: Awaited<ReturnType<typeof servir>>;
before(async () => { srv = await servir(); });
after(async () => { await srv.fechar(); });
const pasta = () => mkdtemp(join(tmpdir(), "captura-"));
const texto = async (dir: string) => readFile(join(dir, "captura.json"), "utf8");

describe("unidades", () => {
  test("sanitização", () => {
    assert.ok(ehCheckout("https://pay.hotmart.com/X"));
    assert.ok(ehCheckout("https://loja.com/checkout/abc"));
    assert.ok(!ehCheckout("https://loja.com/quiz"));
    assert.equal(limparUrl("https://a.com/i.png?aff=1&utm_source=x&w=2"), "https://a.com/i.png?w=2");
    const { value, removidos } = limparJson({ pixelId: "1", cta: "https://pay.kiwify.com.br/a", img: "https://a.com/i.png?aff=9" }) as { value: Record<string, unknown>; removidos: string[] };
    assert.deepEqual(value, { cta: null, img: "https://a.com/i.png" });
    assert.equal(removidos.length, 2);
  });
  test("definição: __NEXT_DATA__ e ruído", () => {
    const passos = [1, 2, 3].map((i) => ({ type: "q", title: `P${i}`, options: [] }));
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { steps: passos } })}</script>`;
    const d = detectarDefinicao([{ url: "x", body: '{"a":1}' }], html, "http://p");
    assert.equal(d?.tipo, "next-data");
    assert.equal(d?.etapas, 3);
    assert.equal(acharEtapas({ a: 1 }), null);
  });
  test("classificação de mídia", () => {
    assert.equal(classificar("https://a/b.gif?x=1"), "gif");
    assert.equal(classificar("https://a/x.lottie"), "lottie");
    assert.equal(classificar("https://a/x.woff2"), "fonte");
    assert.equal(classificar("https://a/x.html"), null);
  });
});

describe("navegador real contra fixtures", { timeout: 600_000 }, () => {
  test("múltipla escolha: marca uma opção e clica em Next", async () => {
    const r = await capturar({ url: `${srv.base}/multipla/`, saida: await pasta() });
    assert.deepEqual(r.telas.map((t) => t.titulo), ["Welcome", "What are your goals?", "How old are you?", "All done"]);
    const metas = r.telas[1].id;
    assert.equal(r.grafo.arestas.filter((a) => a.de === metas && a.para === r.telas[2].id && a.rotulo === "Next").length, 1);
    assert.ok(!r.avisos.some((a) => a.includes(metas)), r.avisos.join("\n"));
  });

  test("carregamento com porcentagem vira uma tela só e o percurso continua", async () => {
    const r = await capturar({ url: `${srv.base}/porcentagem/`, saida: await pasta() });
    assert.equal(r.telas.length, 3, r.telas.map((t) => t.titulo).join(", "));
    assert.equal(r.telas[2].titulo, "Your plan is ready");
    assert.ok(r.grafo.arestas.some((a) => a.de === r.telas[1].id && a.para === r.telas[2].id));
  });

  test("carrossel e contadores animados não geram telas repetidas", async () => {
    const r = await capturar({ url: `${srv.base}/carrossel/`, saida: await pasta() });
    assert.deepEqual(r.telas.map((t) => t.titulo), ["You will be getting rid of", "End"]);
    assert.ok(r.telas[0].textos.some((t) => t.includes("90%")), r.telas[0].textos.join(" / "));
  });

  test("contador regressivo não repete tela e texto de <progress> não vira título", async () => {
    const r = await capturar({ url: `${srv.base}/relogio/`, saida: await pasta() });
    assert.deepEqual(r.telas.map((t) => t.titulo), ["Oferta especial", "Qual é a sua idade?", "Fim"]);
    assert.ok(!r.avisos.some((a) => a.includes("conteúdo diferente")), r.avisos.join("\n"));
  });

  test("funil ramificado gera o grafo correto", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/ramificado/`, saida: dir });
    Captura.parse(JSON.parse(await texto(dir))); // válido pelo esquema
    assert.equal(r.telas.length, 4); // para no formulário de dados pessoais
    const rot = (id: string) => r.telas.find((t) => t.id === id)!.textos[0];
    const porTitulo = (t: string) => r.telas.find((x) => x.textos[0] === t)!.id;
    const inicio = porTitulo("Qual seu objetivo?");
    const qa = porTitulo("Quantos quilos quer perder?");
    const qb = porTitulo("Quantas vezes treina por semana?");
    const lead = porTitulo("Onde enviamos seu resultado?");
    assert.equal(r.grafo.inicio, inicio);
    assert.ok(!r.grafo.nos.some((n) => n.tipo === "checkout"), "não passa do formulário, então não chega ao checkout");
    const arestas = r.grafo.arestas.map((a) => `${rot(a.de) ?? a.de}|${a.rotulo}|${rot(a.para)}|${a.acao}`).sort();
    assert.deepEqual(arestas, [
      "Qual seu objetivo?|Emagrecer|Quantos quilos quer perder?|opcao",
      "Qual seu objetivo?|Ganhar massa|Quantas vezes treina por semana?|opcao",
      "Quantas vezes treina por semana?|2 vezes|Onde enviamos seu resultado?|opcao",
      "Quantas vezes treina por semana?|4 vezes|Onde enviamos seu resultado?|opcao",
      "Quantos quilos quer perder?|10 kg|Onde enviamos seu resultado?|opcao",
      "Quantos quilos quer perder?|5 kg|Onde enviamos seu resultado?|opcao",
    ].sort());
    assert.ok([qa, qb, lead].every(Boolean));
    assert.ok(r.avisos.some((a) => a.includes("formulário de dados pessoais") && a.includes(lead)));
    assert.equal(r.idioma.detectado, "pt-BR");
    assert.ok(r.telas.every((t) => t.print && t.cores.length > 0 && t.fontes.length > 0));
    // animação CSS e campos do formulário
    assert.ok(r.telas.find((t) => t.id === lead)!.animacoes.some((a) => a.tipo === "css-animation" && a.nome === "pulsar" && a.duracaoMs === 1500));
    assert.deepEqual(r.telas.find((t) => t.id === lead)!.campos.map((c) => c.nome), ["nome", "email"]);
    // mídias baixadas com nome pelo hash
    const gif = r.midias.find((m) => m.tipo === "gif")!;
    assert.match(gif.arquivo!, /^arquivos\/[0-9a-f]{16}\.gif$/);
    assert.ok(r.midias.some((m) => m.tipo === "imagem" && m.largura === 200 && m.altura === 120));
    assert.ok((await readdir(join(dir, "arquivos"))).length >= 2);
    assert.ok((await stat(join(dir, r.telas[0].print!))).size > 1000);
  });

  test("não grava checkout, afiliado nem rastreamento e não entra no checkout", async () => {
    const dir = await pasta();
    srv.pedidos.length = 0;
    await capturar({ url: `${srv.base}/ramificado/`, saida: dir });
    const t = await texto(dir);
    for (const proibido of ["aff=123", "aff=999", "/checkout/oferta", "1234567890", "fbevents", "utm_source"]) assert.ok(!t.includes(proibido), `vazou: ${proibido}`);
    assert.ok(!srv.pedidos.some((p) => p.startsWith("/checkout")), "o navegador abriu o checkout");
    assert.ok(!srv.pedidos.includes("/fbevents.js"), "o script de rastreamento foi carregado");
    assert.ok(!srv.pedidos.some((p) => p.includes("teste%40example.com") || p.includes("teste@example.com")), "enviou o formulário");
    assert.ok(!t.includes("Seu resultado está pronto"), "passou do formulário de dados pessoais");
  });

  test("progresso salvo, título repetido e tela de transição", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/progresso/`, saida: dir });
    // cada caminho recomeça do zero, então as duas respostas da primeira pergunta são percorridas
    assert.deepEqual(r.telas.map((t) => t.titulo).sort(), ["Como você dorme?", "Qual sua idade?", "Seu plano está pronto"]);
    assert.ok(!r.telas.some((t) => t.textos.includes("Analisando suas respostas...")), "a tela de transição virou etapa");
    assert.equal(r.grafo.arestas.filter((a) => !a.para.startsWith("checkout:")).length, 4);
    assert.ok(!r.avisos.some((a) => a.includes("conteúdo diferente") || a.includes("Não consegui voltar")), r.avisos.join("\n"));
  });

  test("tela de resposta certa/errada não vira etapa nem tira a reprodução do passo", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/feedback/`, saida: dir });
    assert.deepEqual(r.telas.map((t) => t.titulo), ["Qual número vem depois?", "Qual número vem depois?", "Seção um completa", "Seu resultado está pronto"]);
    assert.ok(!r.telas.some((t) => t.textos.some((x) => x === "Correto!" || x === "Não foi dessa vez")), "a tela de feedback virou etapa");
    // 3 respostas na 1ª pergunta, 3 na 2ª e o "Estou pronto"
    assert.equal(r.grafo.arestas.filter((a) => !a.para.startsWith("checkout:")).length, 7);
    assert.ok(!r.avisos.some((a) => a.includes("conteúdo diferente") || a.includes("não mudou a tela")), r.avisos.join("\n"));
  });

  test("perguntas com o mesmo texto e só a imagem diferente viram telas separadas", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/figuras/`, saida: dir });
    assert.deepEqual(r.telas.map((t) => t.titulo), ["Qual figura completa o padrão?", "Qual figura completa o padrão?", "Seu resultado está pronto"]);
    // A, B e C em cada uma das duas perguntas
    assert.equal(r.grafo.arestas.filter((a) => !a.para.startsWith("checkout:")).length, 6);
    assert.ok(!r.avisos.some((a) => a.includes("não mudou a tela") || a.includes("conteúdo diferente")), r.avisos.join("\n"));
  });

  test("funil linear (várias páginas)", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/linear/`, saida: dir });
    assert.equal(r.telas.length, 3);
    assert.equal(r.grafo.arestas.length, 3);
    assert.deepEqual(r.grafo.arestas.map((a) => a.acao), ["continuar", "continuar", "continuar"]);
    assert.equal(r.grafo.nos.filter((n) => n.tipo === "checkout").length, 1);
  });

  test("definição em JSON vira fonte principal, sanitizada", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/json/`, saida: dir });
    assert.equal(r.fonte?.tipo, "json-da-rede");
    assert.equal(r.fonte?.etapas, 3);
    assert.equal(r.idioma.detectado, "es");
    const def = await readFile(join(dir, "fonte", "definicao.json"), "utf8");
    assert.ok(def.includes("Qual sua idade?"));
    for (const proibido of ["hotmart", "9876543210", "aff=77"]) assert.ok(!def.includes(proibido), `vazou: ${proibido}`);
    assert.equal(r.telas.length, 3);
  });

  test("respeita --max-telas e avisa", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/ramificado/`, saida: dir, maxTelas: 2 });
    assert.equal(r.telas.length, 2);
    assert.ok(r.avisos.some((a) => a.includes("--max-telas")));
  });

  test("limite de tamanho por arquivo", async () => {
    const dir = await pasta();
    const r = await capturar({ url: `${srv.base}/ramificado/`, saida: dir, maxArquivoMb: 0.00001 });
    assert.ok(r.midias.every((m) => m.arquivo === null));
    assert.ok(r.avisos.some((a) => a.includes("maior que o limite")));
  });
});
