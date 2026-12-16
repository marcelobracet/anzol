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
  /** Tempo para explorar os desvios depois de percorrer o caminho principal até o fim. */
  maxTempoDesviosMs?: number;
}

export class CapturaCancelada extends Error {
  constructor() { super("captura cancelada"); this.name = "CapturaCancelada"; }
}

/** Erro do callback `aoCapturarTela`: não pode virar aviso, senão telas se perderiam em silêncio. */
class ErroAoCapturarTela extends Error {
  constructor(causa: unknown) { super(`falha ao gravar a tela: ${(causa as Error)?.message ?? causa}`); this.name = "ErroAoCapturarTela"; }
}

/** `marcar`: em pergunta de múltipla escolha, a opção marcada antes de clicar no botão de avançar. */
interface Acao { tipo: "opcao" | "continuar" | "formulario"; indice: number; rotulo: string; marcar?: { indice: number; rotulo: string }; /** Tela de carregamento com porcentagem: não clica, espera passar. */ esperar?: true }
type Estado = Extracao & { id: string };

/**
 * Imagens entram na assinatura: em testes de figura ("Which tile completes the pattern?") duas perguntas
 * seguidas têm o mesmo texto e os mesmos botões A–F e só as imagens mudam.
 */
const imagens = (e: Extracao) => [...new Set(e.midias.filter((m) => m.dica !== "fundo").map((m) => m.url))].sort().join("¦");
/** Contador regressivo ("00:54", inteiro ou em pedaços) muda a cada segundo: não identifica a tela. */
const semRelogio = (t: string) => t.replace(/\b\d{1,2}(?:¦?:¦?\d{2}){1,2}\b/g, "relógio");
const assinatura = (e: Extracao) =>
  createHash("sha1").update([semRelogio(e.textos.join("¦")), e.clicaveis.map((c) => c.rotulo).join("¦"), e.campos.map((c) => c.nome + c.tipo).join("¦"), imagens(e)].join("##")).digest("hex").slice(0, 12);

function hex(rgb: string): string | null {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (!m || (m[4] !== undefined && parseFloat(m[4]) === 0)) return null;
  return "#" + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("");
}

/** Campo que pede dado pessoal ou de pagamento: a captura para antes dele e nunca envia. */
const DADO_PESSOAL = /mail|tel|phone|whats|celular|nome|name|cpf|cnpj|document|cart|card|cvv|senha|password|endere|address|cep|zip/;
const pedeDadoPessoal = (campos: { tipo: string; nome: string; placeholder: string }[]) =>
  campos.some((c) => DADO_PESSOAL.test(`${c.tipo} ${c.nome} ${c.placeholder}`.toLowerCase()));

const AVANCAR = /^\W*(next|continue|continuar|siguiente|pr[oó]xim[oa]|avan[cç]ar|prosseguir|seguir|confirmar?|submit|done|listo|pronto|weiter|suivant|continuer|avanti|continua)\b/i;

/** Botão que volta no funil ou não tem nome (ícone): fica fora do caminho principal. */
const VOLTAR = /^\W*(back|voltar|volver|atr[aá]s|anterior|previous|zur[uü]ck|retour|indietro)?\W*$/i;

/** Texto que é só uma porcentagem ("38%"), típico de tela "analisando seu perfil". */
const porcentagem = (e: Extracao) => e.textos.find((t) => /^\d{1,3}\s*%$/.test(t.trim())) ?? null;

const botaoAvancar = (e: Extracao) => e.clicaveis.find((c) => AVANCAR.test(c.rotulo));

/**
 * Mesma tela com outro quadro de carrossel ou contador: continua na mesma URL, com a mesma pergunta e o mesmo
 * botão de avançar. Perguntas sem botão de avançar ficam de fora, porque nelas trocar o conteúdo é progresso.
 */
function variacao(a: Extracao, b: Extracao): boolean {
  const ba = botaoAvancar(a); const bb = botaoAvancar(b);
  if (!ba || !bb || ba.rotulo !== bb.rotulo || a.campos.length || b.campos.length) return false;
  const norm = (e: Extracao) => e.textos.map((t) => t.replace(/\d+\s*%/g, "%").trim()).filter((t) => t && t !== ba.rotulo);
  const ta = norm(a); const tb = new Set(norm(b));
  // O texto mais longo costuma ser a pergunta: cabeçalho e rodapé iguais não bastam.
  const maior = ta.reduce((m, t) => (t.length > m.length ? t : m), "");
  return maior !== "" && tb.has(ta[0]) && tb.has(maior) && ta.filter((t) => tb.has(t)).length / ta.length >= 0.6;
}

/** Valor neutro para campos do próprio quiz (idade, peso, altura...), nunca para dado pessoal. */
function valorFalso(c: { tipo: string; nome: string; placeholder: string }): string {
  const k = `${c.tipo} ${c.nome} ${c.placeholder}`.toLowerCase();
  if (/number|idade|age|peso|altura|weight|height/.test(k)) return "30";
  return "teste";
}

export async function capturar(o: Opcoes): Promise<Captura> {
  const maxTelas = o.maxTelas ?? 60;
  const maxTempoDesviosMs = o.maxTempoDesviosMs ?? 10 * 60_000;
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
    /** Contadores que sobem sozinhos (barras, "84% suitable"): espera pararem, senão cada número vira uma tela. */
    const assentar = async (e: Estado): Promise<Estado> => {
      const numeros = (x: Extracao) => x.textos.filter((t) => /\d\s*%/.test(t)).join("¦");
      if (!botaoAvancar(e) || !numeros(e)) return e;
      const limite = Date.now() + 12_000;
      let mudou = Date.now();
      while (Date.now() < limite && Date.now() - mudou < 1_200) {
        checarSinal();
        await page.waitForTimeout(300);
        const agora = await estadoAtual();
        if (numeros(agora) !== numeros(e)) mudou = Date.now();
        e = agora;
      }
      return e;
    };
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

    const inicio = await assentar(await abrirInicio());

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

    const clicar = async (a: { indice: number; rotulo: string }, e: Estado) => {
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
      if (a.marcar) {
        await clicar(a.marcar, e);
        await page.waitForTimeout(400); // o botão de avançar costuma só habilitar depois da marcação
        e = await estadoAtual();
      }
      await clicar(a, e);
    };
    const botoes = (e: Estado) => e.clicaveis.map((c) => c.rotulo).join("¦") + "##" + e.campos.map((c) => c.nome + c.tipo).join("¦");
    /** Mesma pergunta com outro visual: o quiz marcou a resposta como certa/errada e ainda vai avançar sozinho. */
    const mesmaPergunta = (a: Estado, b: Estado) => a.titulo === b.titulo && botoes(a) === botoes(b);
    const aguardarMudanca = async (antes: Estado, urlAntes: string): Promise<Estado> => {
      const depois = await assentar(await aguardarTroca(antes, urlAntes));
      return depois.id !== antes.id && page.url() === urlAntes && variacao(antes, depois) ? { ...depois, id: antes.id } : depois;
    };
    const aguardarTroca = async (antes: Estado, urlAntes: string): Promise<Estado> => {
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
    /** A porcentagem anda sozinha? (Uma estatística parada, como "93%", não é carregamento.) */
    const carregando = async (e: Estado): Promise<boolean> => {
      const antes = porcentagem(e);
      if (!antes) return false;
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(400);
        const agora = porcentagem(await estadoAtual());
        if (agora !== antes) return true;
      }
      return false;
    };
    /** Espera o carregamento sumir, ou parar (100% com botão, pergunta no meio), por até 90 s. */
    const aguardarCarga = async (): Promise<Estado> => {
      const limite = Date.now() + 90_000;
      let e = await estadoAtual();
      let ultimo = porcentagem(e); let mudou = Date.now();
      while (ultimo && Date.now() < limite && Date.now() - mudou < 6_000) {
        checarSinal();
        await page.waitForTimeout(400);
        e = await estadoAtual();
        const agora = porcentagem(e);
        if (agora !== ultimo) { ultimo = agora; mudou = Date.now(); }
      }
      return assentar(await aguardarEstavel(e, Date.now() + esperaTransicaoMs));
    };
    const reproduzir = async (caminho: Acao[]): Promise<Estado> => {
      let e = await assentar(await abrirInicio());
      for (const a of caminho) {
        if (a.esperar) { e = await aguardarCarga(); continue; }
        const urlAntes = page.url();
        await executar(a, e);
        e = await aguardarMudanca(e, urlAntes);
      }
      return e;
    };

    await registrar(inicio);
    caminhos.set(inicio.id, []);
    const veioDe = new Map<string, string>();
    const ehAnterior = (alvo: string, de: string) => {
      for (let t = veioDe.get(de); t; t = veioDe.get(t)) if (t === alvo) return true;
      return false;
    };
    const fila = [inicio.id];
    let truncou = false;
    const externos = new Set<string>();

    type AcaoPossivel = Acao & { checkout?: string };
    /** Ações possíveis numa tela, sem tentar nenhuma. `parar`: motivo de não agir nela. */
    const acoesDe = (base: Estado): { acoes: AcaoPossivel[]; parar?: "dados-pessoais" | "sem-envio" } => {
      if (base.campos.length > 0) {
        // regra do playbook: parar no formulário de e-mail/telefone/pagamento sem enviar dados
        if (pedeDadoPessoal(base.campos)) return { acoes: [], parar: "dados-pessoais" };
        const envio = base.clicaveis.find((c) => c.tag === "button" || c.tag === "input") ?? base.clicaveis[0];
        return envio ? { acoes: [{ tipo: "formulario", indice: envio.indice, rotulo: envio.rotulo }] } : { acoes: [], parar: "sem-envio" };
      }
      const navegaveis = base.clicaveis.filter((c) => {
        if (c.href && !ehCheckout(c.href) && new URL(c.href).origin !== new URL(o.url).origin) { externos.add(dominioDe(c.href)); return false; }
        return true;
      });
      return { acoes: navegaveis.map((c) => ({ tipo: navegaveis.length > 1 ? "opcao" : "continuar", indice: c.indice, rotulo: c.rotulo, checkout: c.href && ehCheckout(c.href) ? dominioDe(c.href) : undefined })) };
    };
    const paraCheckout = (de: string, dominio: string, a: Acao) => { // registrar que existe, nunca entrar
      checkouts.add(dominio);
      const nid = `checkout:${dominio}`;
      nos.set(nid, { id: nid, tipo: "checkout", dominio });
      arestas.push({ de, para: nid, rotulo: a.rotulo, acao: a.tipo });
    };

    // 2. Caminho principal: segue em frente a partir da tela aberta, sem recomeçar o funil a cada clique.
    // Os cliques que não trocam a tela ficam marcados, então o "Next" da múltipla escolha avança sozinho.
    const feitas = new Map<string, Set<string>>();
    const cargas = new Map<string, string>(); // URL -> id da tela de carregamento já registrada
    const semPendencia = new Set<string>(); // telas em que não sobrou nada para o passo 3
    const chaveAcao = (a: Acao) => `${a.indice}¦${a.rotulo}`;
    let atual: Estado | null = inicio;
    while (atual && !truncou) {
      const tela: Estado = atual;
      const caminho = caminhos.get(tela.id)!;
      const jaFeitas = new Set<string>();
      feitas.set(tela.id, jaFeitas);
      atual = null;
      if (!botaoAvancar(tela) && await carregando(tela)) {
        cargas.set(page.url(), tela.id);
        semPendencia.add(tela.id);
        const depois = await aguardarCarga();
        if (depois.id === tela.id) { avisos.push(`O carregamento da tela ${tela.id} não terminou; as telas depois dele podem faltar`); break; }
        const acao: Acao = { tipo: "continuar", indice: -1, rotulo: "(avança sozinha)", esperar: true };
        if (!telas.has(depois.id)) {
          if (telas.size >= maxTelas) { truncou = true; avisos.push(`Limite de ${maxTelas} telas atingido (--max-telas)`); break; }
          await registrar(depois);
          caminhos.set(depois.id, [...caminho, acao]);
          veioDe.set(depois.id, tela.id);
          fila.push(depois.id);
          atual = depois;
        }
        arestas.push({ de: tela.id, para: depois.id, rotulo: acao.rotulo, acao: acao.tipo });
        continue;
      }
      const { acoes, parar } = acoesDe(tela);
      const ordem = acoes.filter((a) => !a.checkout && !VOLTAR.test(a.rotulo));
      let marcada: Acao | undefined;
      for (const a of ordem) {
        checarSinal();
        if (arestas.length >= maxCaminhos) break; // quem avisa do limite é o passo 3
        try {
          const urlAntes = page.url();
          await executar(a, await estadoAtual());
          const depois = await aguardarMudanca(tela, urlAntes);
          jaFeitas.add(chaveAcao(a));
          const acao: Acao = marcada && AVANCAR.test(a.rotulo) ? { ...a, tipo: "continuar", marcar: { indice: marcada.indice, rotulo: marcada.rotulo } } : a;
          if (checkoutNaAcao) { paraCheckout(tela.id, checkoutNaAcao, acao); break; }
          if (depois.id === tela.id) { marcada ??= a; continue; }
          if (!telas.has(depois.id)) {
            if (telas.size >= maxTelas) { truncou = true; avisos.push(`Limite de ${maxTelas} telas atingido (--max-telas)`); break; }
            await registrar(depois);
            caminhos.set(depois.id, [...caminho, acao]);
            veioDe.set(depois.id, tela.id);
            fila.push(depois.id);
            atual = depois;
          }
          arestas.push({ de: tela.id, para: depois.id, rotulo: a.rotulo, acao: acao.tipo });
          break;
        } catch (err) {
          if (fatal(err)) throw err;
          break; // o passo 3 tenta de novo, do começo, e avisa se falhar
        }
      }
      const saiu = arestas.some((x) => x.de === tela.id);
      if (saiu && !parar && acoes.every((a) => jaFeitas.has(chaveAcao(a)) || !a.rotulo.trim())) semPendencia.add(tela.id);
    }

    // 3. Desvios: volta em cada tela e tenta o que sobrou, refazendo o caminho do começo.
    const fimDesvios = Date.now() + maxTempoDesviosMs;
    while (fila.length && !truncou) {
      checarSinal();
      const id = fila.shift()!;
      if (semPendencia.has(id)) continue;
      const caminho = caminhos.get(id)!;
      const jaFeitas = feitas.get(id) ?? new Set<string>();
      if (Date.now() > fimDesvios) {
        avisos.push(`Tempo esgotado para explorar desvios: ${fila.length + 1} tela(s) sem todas as opções testadas; o caminho principal foi percorrido antes`);
        break;
      }
      let base: Estado;
      try { base = await reproduzir(caminho); } catch (err) { if (fatal(err)) throw err; avisos.push(`Não consegui voltar à tela ${id}: ${(err as Error).message}`); continue; }
      if (base.id !== id) avisos.push(`Tela ${id} reproduzida com conteúdo diferente (${base.id}); percurso pode estar incompleto`);
      if (base.id !== id && telas.has(base.id)) continue; // caiu em outra tela já conhecida: clicar aqui criaria ligações erradas

      const possiveis = acoesDe(base);
      if (possiveis.parar === "dados-pessoais") avisos.push(`Parei no formulário de dados pessoais da tela ${id} sem enviar nada; as telas depois dele não foram capturadas`);
      if (possiveis.parar === "sem-envio") avisos.push(`Formulário sem botão de envio na tela ${id}`);
      const saiuNoPrincipal = arestas.some((x) => x.de === id);
      // Se a tela já avançou no caminho principal, o que não teve efeito lá não precisa ser repetido.
      const acoes = possiveis.acoes.filter((a) => !(saiuNoPrincipal && jaFeitas.has(chaveAcao(a))));

      const semEfeito: Acao[] = [];
      let avancou = saiuNoPrincipal;
      let tentouMultipla = false;
      for (let i = 0; i < acoes.length; i++) {
        checarSinal();
        const a = acoes[i];
        if (arestas.length >= maxCaminhos) { truncou = true; avisos.push(`Limite de ${maxCaminhos} caminhos atingido (--max-caminhos)`); break; }
        if (a.checkout) { paraCheckout(id, a.checkout, a); continue; }
        try {
          if (i > 0) { base = await reproduzir(caminho); }
          const urlAntes = page.url();
          await executar(a, base);
          let depois = await aguardarMudanca(base, urlAntes);
          const carga = cargas.get(page.url());
          if (carga && porcentagem(depois) && !telas.has(depois.id)) depois = { ...depois, id: carga }; // mesmo carregamento, outra porcentagem
          if (checkoutNaAcao) {
            paraCheckout(id, checkoutNaAcao, a);
            avancou = true;
            if (a.marcar) break;
            continue;
          }
          if (depois.id === id) { if (!a.marcar) semEfeito.push(a); }
          else if (!ehAnterior(depois.id, id)) avancou = true; // o botão "voltar" não conta
          if (depois.id !== id && !telas.has(depois.id)) {
            if (telas.size >= maxTelas) { truncou = true; avisos.push(`Limite de ${maxTelas} telas atingido (--max-telas)`); break; }
            await registrar(depois);
            caminhos.set(depois.id, [...caminho, a]);
            veioDe.set(depois.id, id);
            fila.push(depois.id);
          }
          if (depois.id !== id) arestas.push({ de: id, para: depois.id, rotulo: a.rotulo, acao: a.tipo });
        } catch (err) {
          if (fatal(err)) throw err;
          avisos.push(`Falha ao seguir "${a.rotulo}" na tela ${id}: ${(err as Error).message}`);
        }
        if (avancou && a.marcar) break; // múltipla escolha: qualquer marcação leva à mesma próxima tela
        // Nenhum clique sozinho avançou: é "marque e clique em Next". Tenta cada opção seguida do botão.
        if (i === acoes.length - 1 && !avancou && !tentouMultipla) {
          tentouMultipla = true;
          const botao = [...semEfeito].reverse().find((x) => AVANCAR.test(x.rotulo));
          if (botao) acoes.push(...semEfeito.filter((x) => x !== botao).map((x) => ({ ...botao, tipo: "continuar" as const, marcar: { indice: x.indice, rotulo: x.rotulo } })));
        }
      }
      if (!truncou && !avancou && semEfeito.length) avisos.push(`A tela ${id} não avançou com nenhum clique; as telas depois dela podem faltar`);
      else if (!tentouMultipla) for (const a of semEfeito) avisos.push(`"${a.rotulo}" na tela ${id} não mudou a tela`);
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
