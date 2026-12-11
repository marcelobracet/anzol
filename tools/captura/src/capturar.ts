import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import { Captura, type Midia, type Tela } from "./esquema.ts";
import { detectarDefinicao, ehLottie, type RespostaJson } from "./fonte.ts";
import { detectarIdioma } from "./idioma.ts";
import { baixar, classificar, type Tipo } from "./midias.ts";
import { extrair, SEL_CAMPO, SEL_CLICAVEL, type Extracao } from "./pagina.ts";
import { dominioDe, ehCheckout, ehCheckoutDominio, ehRastreio, limparJson, limparUrl } from "./sanitizar.ts";

export interface Opcoes {
  url: string;
  saida: string;
  maxTelas?: number;
  maxCaminhos?: number;
  maxArquivoMb?: number;
  visivel?: boolean;
  /** Chamado assim que cada tela é registrada (índice 0 = tela inicial), antes de seguir para a próxima. */
  aoCapturarTela?: (tela: Tela, indice: number) => Promise<void>;
  /** Cancela a captura: checado entre telas e entre ações; o navegador é fechado. */
  sinal?: AbortSignal;
  /** Quanto esperar uma tela de transição sem botões ("Analisando suas respostas...") passar. */
  esperaTransicaoMs?: number;
  /** Quanto esperar a tela de "resposta certa/errada" (mesma pergunta, mesmos botões) dar lugar à próxima. */
  esperaFeedbackMs?: number;
}

export class CapturaCancelada extends Error {
  constructor() { super("captura cancelada"); this.name = "CapturaCancelada"; }
}

/** Erro do callback `aoCapturarTela`: não pode virar aviso, senão telas se perderiam em silêncio. */
class ErroAoCapturarTela extends Error {
  constructor(causa: unknown) { super(`falha ao gravar a tela: ${(causa as Error)?.message ?? causa}`); this.name = "ErroAoCapturarTela"; }
}

interface Acao { tipo: "opcao" | "continuar" | "formulario"; indice: number; rotulo: string }
type Estado = Extracao & { id: string };

/**
 * Imagens entram na assinatura: em testes de figura ("Which tile completes the pattern?") duas perguntas
 * seguidas têm o mesmo texto e os mesmos botões A–F e só as imagens mudam.
 */
const imagens = (e: Extracao) => [...new Set(e.midias.filter((m) => m.dica !== "fundo").map((m) => m.url))].sort().join("¦");
const assinatura = (e: Extracao) =>
  createHash("sha1").update([e.textos.join("¦"), e.clicaveis.map((c) => c.rotulo).join("¦"), e.campos.map((c) => c.nome + c.tipo).join("¦"), imagens(e)].join("##")).digest("hex").slice(0, 12);

function hex(rgb: string): string | null {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m || (m[4] !== undefined && parseFloat(m[4]) === 0)) return null;
  return "#" + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
}

/** Campo que pede dado pessoal ou de pagamento: a captura para antes dele e nunca envia. */
const DADO_PESSOAL = /mail|tel|phone|whats|celular|nome|name|cpf|cnpj|document|cart|card|cvv|senha|password|endere|address|cep|zip/;
const pedeDadoPessoal = (campos: { tipo: string; nome: string; placeholder: string }[]) =>
  campos.some((c) => DADO_PESSOAL.test(`${c.tipo} ${c.nome} ${c.placeholder}`.toLowerCase()));

/** Valor neutro para campos do próprio quiz (idade, peso, altura...), nunca para dado pessoal. */
function valorFalso(c: { tipo: string; nome: string; placeholder: string }): string {
  const k = `${c.tipo} ${c.nome} ${c.placeholder}`.toLowerCase();
  if (/number|idade|age|peso|altura|weight|height/.test(k)) return "30";
  return "teste";
}

export async function capturar(o: Opcoes): Promise<Captura> {
  const maxTelas = o.maxTelas ?? 40;
  const maxCaminhos = o.maxCaminhos ?? 200;
  const maxArquivoMb = o.maxArquivoMb ?? 10;
  const esperaTransicaoMs = o.esperaTransicaoMs ?? 10_000;
  const esperaFeedbackMs = o.esperaFeedbackMs ?? 3_000;
  const viewport = { largura: 390, altura: 844 };
  const avisos: string[] = [];
  const checkouts = new Set<string>();
  let checkoutNaAcao: string | null = null;
  const respostasJson: RespostaJson[] = [];
  const redeMidias = new Map<string, Tipo>();

  await mkdir(join(o.saida, "prints"), { recursive: true });
  // Em contêiner (usuário não-root, /dev/shm pequeno) o Chromium precisa destes argumentos.
  const args = process.env.CAPTURA_SEM_SANDBOX === "1" ? ["--no-sandbox", "--disable-dev-shm-usage"] : [];
  const browser = await chromium.launch({ headless: !o.visivel, args });
  const cancelar = () => { browser.close().catch(() => {}); };
  const checarSinal = () => { if (o.sinal?.aborted) throw new CapturaCancelada(); };
  const fatal = (err: unknown) => o.sinal?.aborted || err instanceof CapturaCancelada || err instanceof ErroAoCapturarTela;
  o.sinal?.addEventListener("abort", cancelar, { once: true });
  try {
    checarSinal();
    const ctx: BrowserContext = await browser.newContext({ viewport: { width: viewport.largura, height: viewport.altura }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    // Rastreamento não dispara (não suja o Pixel do original) e checkout nunca é aberto.
    await ctx.route("**/*", async (route) => {
      const req = route.request(); const u = req.url();
      if (ehRastreio(u)) return route.abort();
      const nav = req.isNavigationRequest() && req.frame() === page.mainFrame();
      if ((nav && ehCheckout(u)) || (!nav && ehCheckoutDominio(u))) {
        checkouts.add(dominioDe(u)); checkoutNaAcao = dominioDe(u);
        return route.abort();
      }
      return route.continue();
    });
    const page: Page = await ctx.newPage();
    page.on("response", async (r) => {
      try {
        const u = r.url(); const ct = r.headers()["content-type"] ?? "";
        if (/json/i.test(ct) || /\.json(\?|$)/i.test(u)) {
          const body = await r.text();
          if (body.length > 5_000_000) return;
          try { if (ehLottie(JSON.parse(body))) { redeMidias.set(u, "lottie"); return; } } catch { return; }
          respostasJson.push({ url: u, body });
        } else {
          const t = classificar(u, ct);
          if (t === "fonte" || t === "lottie") redeMidias.set(u, t);
        }
      } catch { /* resposta sem corpo (redirecionamento, abortada) */ }
    });

    const carregar = async () => { await page.goto(o.url, { waitUntil: "domcontentloaded" }); await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {}); };
    const estadoAtual = async (): Promise<Estado> => { const e = await extrair(page); return { ...e, id: assinatura(e) }; };
    /**
     * A tela só conta quando duas leituras seguidas batem (a animação de entrada terminou) e ela tem
     * o que clicar ou preencher. Tela de transição sem botões é esperada até `esperaTransicaoMs`.
     */
    const aguardarEstavel = async (atual: Estado, limite: number): Promise<Estado> => {
      // Compara só botões e campos: um cronômetro na tela muda o texto a cada segundo e nunca "estabilizaria".
      const chave = (e: Estado) => e.clicaveis.map((c) => c.rotulo).join("¦") + "##" + e.campos.map((c) => c.nome + c.tipo).join("¦") + "##" + imagens(e);
      let anterior: string | null = null;
      while (Date.now() < limite) {
        const interativa = atual.clicaveis.length > 0 || atual.campos.length > 0;
        if (interativa && chave(atual) === anterior) return atual;
        anterior = chave(atual);
        await page.waitForTimeout(250);
        atual = await estadoAtual();
      }
      return atual;
    };
    /**
     * Abre o funil do zero. Muitos quizzes guardam o progresso em cookie ou localStorage e, sem limpar,
     * a segunda visita retoma da última pergunta em vez de começar do início.
     */
    const abrirInicio = async (): Promise<Estado> => {
      await ctx.clearCookies();
      await carregar();
      const tinhaProgresso = await page.evaluate(() => {
        const n = localStorage.length + sessionStorage.length;
        localStorage.clear(); sessionStorage.clear();
        return n > 0;
      }).catch(() => false);
      if (tinhaProgresso) { await ctx.clearCookies(); await carregar(); }
      return aguardarEstavel(await estadoAtual(), Date.now() + esperaTransicaoMs);
    };

    const inicio = await abrirInicio();

    // 1. Definição do funil (fonte principal quando existe)
    let fonte: Captura["fonte"] = null;
    const def = detectarDefinicao(respostasJson, await page.content(), page.url());
    if (def) {
      const { value, removidos } = limparJson(def.dados);
      await mkdir(join(o.saida, "fonte"), { recursive: true });
      await writeFile(join(o.saida, "fonte", "definicao.json"), JSON.stringify(value, null, 2));
      fonte = { tipo: def.tipo, url: limparUrl(def.url), arquivo: "fonte/definicao.json", etapas: def.etapas, principal: true };
      if (removidos.length) avisos.push(`Definição do funil: ${removidos.length} item(ns) de checkout/rastreamento removidos`);
    }

    // 2/3. Percurso
    const telas = new Map<string, Tela>();
    const nos = new Map<string, { id: string; tipo: "tela" | "checkout"; dominio?: string }>();
    const arestas: Captura["grafo"]["arestas"] = [];
    const caminhos = new Map<string, Acao[]>();
    const midiasPorUrl = new Map<string, { tipo: Tipo; largura: number | null; altura: number | null; telas: Set<string> }>();
    const contagemCores = new Map<string, number>();
    const contagemFontes = new Map<string, number>();
    let seq = 0;

    const registrar = async (e: Estado): Promise<void> => {
      const print = `prints/${String(++seq).padStart(3, "0")}-${e.id}.png`;
      await page.screenshot({ path: join(o.saida, print), fullPage: true }).catch((err) => { avisos.push(`Sem print da tela ${e.id}: ${err.message}`); });
      const cores = new Set<string>(); const fontes = new Set<string>();
      for (const s of e.estilos) {
        for (const c of [hex(s.cor), hex(s.fundo)]) if (c) { cores.add(c); contagemCores.set(c, (contagemCores.get(c) ?? 0) + 1); }
        fontes.add(s.familia); contagemFontes.set(s.familia, (contagemFontes.get(s.familia) ?? 0) + 1);
      }
      const urls: string[] = [];
      for (const m of e.midias) {
        if (m.url.startsWith("data:") || m.url.startsWith("blob:")) continue;
        if (ehCheckout(m.url) || ehRastreio(m.url)) continue;
        const url = limparUrl(m.url);
        const tipo = (m.dica === "lottie" ? "lottie" : classificar(url)) ?? (m.dica === "video" ? "video" : "imagem");
        const atual = midiasPorUrl.get(url) ?? { tipo, largura: m.largura, altura: m.altura, telas: new Set<string>() };
        atual.telas.add(e.id); midiasPorUrl.set(url, atual); urls.push(url);
      }
      const dest = (href: string | null): "interno" | "checkout" | "externo" | "nenhum" =>
        !href ? "nenhum" : ehCheckout(href) ? "checkout" : new URL(href).origin === new URL(o.url).origin ? "interno" : "externo";
      telas.set(e.id, {
        id: e.id, url: limparUrl(page.url()), titulo: e.titulo, textos: e.textos,
        clicaveis: e.clicaveis.map((c) => ({ rotulo: c.rotulo, tag: c.tag, destino: dest(c.href) })),
        campos: e.campos.map(({ tag, tipo, nome, placeholder, obrigatorio }) => ({ tag, tipo, nome, placeholder, obrigatorio })),
        midias: [...new Set(urls)], animacoes: e.animacoes, cores: [...cores], fontes: [...fontes], print,
      });
      nos.set(e.id, { id: e.id, tipo: "tela" });
      if (o.aoCapturarTela) {
        try { await o.aoCapturarTela(telas.get(e.id)!, seq - 1); } catch (err) { throw new ErroAoCapturarTela(err); }
      }
    };

    const clicar = async (a: Acao, e: Estado) => {
      const c = e.clicaveis.find((x) => x.rotulo === a.rotulo) ?? e.clicaveis.find((x) => x.indice === a.indice);
      if (!c) throw new Error(`elemento "${a.rotulo}" não encontrado`);
      await page.locator(SEL_CLICAVEL).nth(c.indice).click({ timeout: 5000, force: true }) /* botões com animação infinita nunca ficam "estáveis" */;
    };
    const executar = async (a: Acao, e: Estado) => {
      checkoutNaAcao = null;
      if (a.tipo === "formulario") {
        for (const c of e.campos) {
          const alvo = page.locator(SEL_CAMPO).nth(c.indice);
          if (c.tag === "select") await alvo.selectOption({ index: 1 }).catch(() => alvo.selectOption({ index: 0 }));
          else await alvo.fill(valorFalso(c));
        }
      }
      await clicar(a, e);
    };
    const botoes = (e: Estado) => e.clicaveis.map((c) => c.rotulo).join("¦") + "##" + e.campos.map((c) => c.nome + c.tipo).join("¦");
    /** Mesma pergunta com outro visual: o quiz marcou a resposta como certa/errada e ainda vai avançar sozinho. */
    const mesmaPergunta = (a: Estado, b: Estado) => a.titulo === b.titulo && botoes(a) === botoes(b);
    const aguardarMudanca = async (antes: Estado, urlAntes: string): Promise<Estado> => {
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      const comeco = Date.now();
      let atual = await estadoAtual();
      while (atual.id === antes.id && page.url() === urlAntes && !checkoutNaAcao && Date.now() < comeco + 2000) {
        await page.waitForTimeout(100); atual = await estadoAtual();
      }
      // Sem isso a tela de feedback vira "a próxima tela" e, ao refazer o caminho, o clique seguinte cai
      // nela em vez da pergunta nova: a reprodução fica um passo atrás.
      const fimFeedback = Date.now() + esperaFeedbackMs;
      while (atual.id !== antes.id && mesmaPergunta(atual, antes) && page.url() === urlAntes && !checkoutNaAcao && Date.now() < fimFeedback) {
        await page.waitForTimeout(100); atual = await estadoAtual();
      }
      if (checkoutNaAcao) return atual;
      return aguardarEstavel(atual, Math.max(comeco + esperaTransicaoMs, Date.now() + 2000));
    };
    const reproduzir = async (caminho: Acao[]): Promise<Estado> => {
      let e = await abrirInicio();
      for (const a of caminho) {
        const urlAntes = page.url();
        await executar(a, e);
        e = await aguardarMudanca(e, urlAntes);
      }
      return e;
    };

    await registrar(inicio);
    caminhos.set(inicio.id, []);
    const fila = [inicio.id];
    let truncou = false;
    const externos = new Set<string>();
    const formulariosPessoais = new Set<string>();

    while (fila.length && !truncou) {
      checarSinal();
      const id = fila.shift()!;
      const caminho = caminhos.get(id)!;
      let base: Estado;
      try { base = await reproduzir(caminho); } catch (err) { if (fatal(err)) throw err; avisos.push(`Não consegui voltar à tela ${id}: ${(err as Error).message}`); continue; }
      if (base.id !== id) avisos.push(`Tela ${id} reproduzida com conteúdo diferente (${base.id}); percurso pode estar incompleto`);

      // ações possíveis nesta tela
      const acoes: (Acao & { checkout?: string })[] = [];
      const preenchiveis = base.campos.length > 0;
      const links = base.clicaveis;
      if (preenchiveis && pedeDadoPessoal(base.campos)) {
        // regra do playbook: parar no formulário de e-mail/telefone/pagamento sem enviar dados
        formulariosPessoais.add(id);
        avisos.push(`Parei no formulário de dados pessoais da tela ${id} sem enviar nada; as telas depois dele não foram capturadas`);
      } else if (preenchiveis) {
        const envio = links.find((c) => c.tag === "button" || c.tag === "input") ?? links[0];
        if (envio) acoes.push({ tipo: "formulario", indice: envio.indice, rotulo: envio.rotulo });
        else avisos.push(`Formulário sem botão de envio na tela ${id}`);
      } else {
        const navegaveis = links.filter((c) => {
          if (c.href && !ehCheckout(c.href) && new URL(c.href).origin !== new URL(o.url).origin) { externos.add(dominioDe(c.href)); return false; }
          return true;
        });
        for (const c of navegaveis) {
          acoes.push({ tipo: navegaveis.length > 1 ? "opcao" : "continuar", indice: c.indice, rotulo: c.rotulo, checkout: c.href && ehCheckout(c.href) ? dominioDe(c.href) : undefined });
        }
      }

      for (let i = 0; i < acoes.length; i++) {
        checarSinal();
        const a = acoes[i];
        if (arestas.length >= maxCaminhos) { truncou = true; avisos.push(`Limite de ${maxCaminhos} caminhos atingido (--max-caminhos)`); break; }
        if (a.checkout) { // registrar que existe, nunca entrar
          checkouts.add(a.checkout);
          const nid = `checkout:${a.checkout}`;
          nos.set(nid, { id: nid, tipo: "checkout", dominio: a.checkout });
          arestas.push({ de: id, para: nid, rotulo: a.rotulo, acao: a.tipo });
          continue;
        }
        try {
          if (i > 0) { base = await reproduzir(caminho); }
          const urlAntes = page.url();
          await executar(a, base);
          const depois = await aguardarMudanca(base, urlAntes);
          if (checkoutNaAcao) {
            const nid = `checkout:${checkoutNaAcao}`;
            nos.set(nid, { id: nid, tipo: "checkout", dominio: checkoutNaAcao });
            arestas.push({ de: id, para: nid, rotulo: a.rotulo, acao: a.tipo });
            continue;
          }
          if (depois.id === id) { avisos.push(`"${a.rotulo}" na tela ${id} não mudou a tela`); continue; }
          if (!telas.has(depois.id)) {
            if (telas.size >= maxTelas) { truncou = true; avisos.push(`Limite de ${maxTelas} telas atingido (--max-telas)`); break; }
            await registrar(depois);
            caminhos.set(depois.id, [...caminho, a]);
            fila.push(depois.id);
          }
          arestas.push({ de: id, para: depois.id, rotulo: a.rotulo, acao: a.tipo });
        } catch (err) {
          if (fatal(err)) throw err;
          avisos.push(`Falha ao seguir "${a.rotulo}" na tela ${id}: ${(err as Error).message}`);
        }
      }
    }
    for (const d of externos) avisos.push(`Link para fora do funil ignorado: ${d}`);
    for (const d of checkouts) avisos.push(`Checkout encontrado e não aberto: ${d}`);

    // 5. Mídias do DOM + fontes/Lottie vistos na rede
    for (const [url, tipo] of redeMidias) {
      if (ehCheckout(url) || ehRastreio(url)) continue;
      const u = limparUrl(url);
      if (!midiasPorUrl.has(u)) midiasPorUrl.set(u, { tipo, largura: null, altura: null, telas: new Set() });
    }
    const limiteBytes = maxArquivoMb * 1024 * 1024;
    const midias: Midia[] = [];
    for (const [url, m] of midiasPorUrl) {
      let arquivo: string | null = null; let bytes: number | null = null;
      try { ({ arquivo, bytes } = await baixar(ctx.request, url, join(o.saida, "arquivos"), limiteBytes)); }
      catch (err) { avisos.push(`Mídia não baixada (${url}): ${(err as Error).message}`); }
      midias.push({ url, tipo: m.tipo, largura: m.largura, altura: m.altura, arquivo, bytes, telas: [...m.telas] });
    }

    const idioma = detectarIdioma(inicio.lang, [...telas.values()].flatMap((t) => t.textos).join(" "));
    const resultado = Captura.parse({
      versao: 1, origem: limparUrl(o.url), capturadoEm: new Date().toISOString(), idioma, viewport,
      limites: { maxTelas, maxCaminhos, maxArquivoMb }, fonte,
      telas: [...telas.values()],
      grafo: { inicio: inicio.id, nos: [...nos.values()], arestas },
      midias,
      fontes: [...contagemFontes].map(([familia, usos]) => ({ familia, usos })).sort((a, b) => b.usos - a.usos),
      cores: [...contagemCores].map(([valor, usos]) => ({ valor, usos })).sort((a, b) => b.usos - a.usos),
      checkoutsEncontrados: [...checkouts], avisos,
    });
    await writeFile(join(o.saida, "captura.json"), JSON.stringify(resultado, null, 2));
    return resultado;
  } catch (err) {
    // Com o navegador fechado pelo cancelamento, qualquer erro do Playwright vira cancelamento.
    if (o.sinal?.aborted && !(err instanceof CapturaCancelada)) throw new CapturaCancelada();
    throw err;
  } finally {
    o.sinal?.removeEventListener("abort", cancelar);
    await browser.close().catch(() => {});
  }
}
