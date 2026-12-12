import { stat } from "node:fs/promises";
import { chromium, type BrowserContext, type Response } from "playwright-core";
import { SessaoExpirada, type Navegador } from "./coletar.ts";

export const SWIPE_LOGIN_URL = "https://www.swipeoffers.com.br/login";
const ehLogin = (u: string) => { try { return /^\/(login|entrar|sign-?in)(\/|$)/i.test(new URL(u).pathname); } catch { return false; } };

export interface OpcoesNavegador {
  /** Arquivo de storageState salvo por `npm run swipe:login` (env SWIPE_SESSAO). */
  sessaoArquivo: string;
  visivel?: boolean;
  esperaMs?: number;
  /** Tempo máximo por arquivo baixado. */
  downloadMs?: number;
}

const argsSemSandbox = () => (process.env.CAPTURA_SEM_SANDBOX === "1" ? ["--no-sandbox", "--disable-dev-shm-usage"] : []);

/**
 * Navegador real: Chromium com a sessão salva. A API do Swipe Offers devolve 401 a quem chama direto
 * (a autenticação é um token que só a página tem), então abrimos a página e interceptamos as respostas.
 * Os arquivos são baixados por `context.request`, que herda cookies e cabeçalhos do contexto.
 */
export async function abrirNavegadorSwipe(o: OpcoesNavegador): Promise<Navegador> {
  const existe = await stat(o.sessaoArquivo).then((s) => s.isFile(), () => false);
  if (!existe) throw new SessaoExpirada("Sem sessão salva do Swipe Offers (rode npm run swipe:login)");
  const browser = await chromium.launch({ headless: !o.visivel, args: argsSemSandbox() });
  let ctx: BrowserContext;
  try { ctx = await browser.newContext({ storageState: o.sessaoArquivo }); } catch (e) { await browser.close(); throw e; }
  const espera = o.esperaMs ?? 45_000;

  return {
    async abrirOferta(urlPagina, fonteId) {
      const page = await ctx.newPage();
      const rotaContent = (r: Response) => r.request().method() === "GET" && new URL(r.url()).pathname === `/api/swipes/${fonteId}/content`;
      const rotaPublico = (r: Response) => r.request().method() === "GET" && new URL(r.url()).pathname === `/api/swipes/${fonteId}/publico`;
      const content = page.waitForResponse(rotaContent, { timeout: espera });
      const publico = page.waitForResponse(rotaPublico, { timeout: espera }).catch(() => null);
      const login = page.waitForURL((u) => ehLogin(u.toString()), { timeout: espera }).then(() => { throw new SessaoExpirada(); });
      content.catch(() => {}); login.catch(() => {});
      await page.goto(urlPagina, { waitUntil: "domcontentloaded", timeout: espera }).catch(() => {});
      if (ehLogin(page.url())) throw new SessaoExpirada();
      let resp: Response;
      try {
        resp = await Promise.race([content, login]);
      } catch (e) {
        if (e instanceof SessaoExpirada || ehLogin(page.url())) throw new SessaoExpirada();
        throw new Error("A página da oferta não carregou a lista de arquivos a tempo");
      }
      if (resp.status() === 401 || resp.status() === 403) throw new SessaoExpirada();
      if (!resp.ok()) throw new Error(`Swipe Offers respondeu ${resp.status()} na lista de arquivos`);
      const conteudo = await resp.json();
      // /publico é opcional: o formato é desconhecido e uma falha aqui não impede a coleta.
      const pr = await Promise.race([publico, new Promise<null>((ok) => setTimeout(() => ok(null), 5000))]);
      const publicoJson = pr && pr.ok() ? await pr.json().catch(() => null) : null;
      await page.close().catch(() => {});
      return { conteudo, publico: publicoJson };
    },
    async baixar(url) {
      const r = await ctx.request.get(url, { timeout: o.downloadMs ?? 600_000, failOnStatusCode: false });
      if (r.status() === 401 || r.status() === 403) throw new SessaoExpirada();
      if (!r.ok()) throw new Error(`HTTP ${r.status()}`);
      if (ehLogin(r.url())) throw new SessaoExpirada();
      return await r.body();
    },
    async fechar() { await browser.close(); },
  };
}
