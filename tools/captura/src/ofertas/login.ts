// `npm run swipe:login`: abre o navegador VISÍVEL na página de login do Swipe Offers; quando você entra,
// salva a sessão (cookies + localStorage + IndexedDB) em SWIPE_SESSAO. A senha fica só no site; o arquivo
// da sessão é um segredo: nunca vai para o repositório (veja .gitignore).
import { mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { chromium } from "playwright-core";
import { SWIPE_LOGIN_URL } from "./navegador.ts";

const arquivo = process.env.SWIPE_SESSAO;
if (!arquivo) {
  console.error("Defina SWIPE_SESSAO com o caminho do arquivo onde a sessão será salva (fora do repositório).");
  process.exit(1);
}
const destino = resolve(arquivo);

const browser = await chromium.launch({ headless: false });
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(SWIPE_LOGIN_URL);
console.log("Entre no Swipe Offers na janela que abriu. Esta tela fecha sozinha quando o login terminar (até 10 min).");
try {
  await page.waitForURL((u) => !/^\/(login|entrar|sign-?in)(\/|$)/i.test(u.pathname) && u.hostname.endsWith("swipeoffers.com.br"), { timeout: 10 * 60_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(2500); // dá tempo de o site gravar o token
  await mkdir(dirname(destino), { recursive: true });
  await ctx.storageState({ path: destino, indexedDB: true });
  console.log(`Sessão salva em ${destino}`);
} catch {
  console.error("Não detectei o login a tempo; nada foi salvo.");
  process.exitCode = 1;
} finally {
  await browser.close();
}
