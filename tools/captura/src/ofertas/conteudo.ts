import { limparFunilUrl, nomeDoArquivo, nomeSeguro, tipoDoArquivo, tirarK } from "./limpar.ts";

export interface LinksOferta {
  /** Já limpo (sem utm etc.). */
  funilUrl: string | null;
  funilUrlOriginal: string | null;
  checkoutUrl: string | null;
  libraryUrl: string | null;
  libraryPageId: string | null;
  libraryUrlCanonica: string | null;
  contentUrl: string | null;
}

export interface PreviewArquivo { poster: string | null; gif: string | null; thumb: string | null }

export interface ArquivoOrigem {
  pasta: string;
  nome: string;
  tipo: string;
  /** Sem o parâmetro k: é o que vai para o banco. */
  urlOrigem: string;
  /** Com o k: só para baixar, nunca gravar. */
  urlDownload: string;
  preview: PreviewArquivo | null;
}

export interface Conteudo { links: LinksOferta; arquivos: ArquivoOrigem[] }

export class ConteudoInvalido extends Error {}

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const texto2 = (v: unknown): string | null => (typeof v === "number" ? String(v) : texto(v));
const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Id do arquivo na URL `/api/arquivos/<uuid>/<nome>`, para casar com `previews`. */
function idDoArquivo(u: string): string | null {
  try { return new URL(u).pathname.match(/\/arquivos\/([^/]+)\//)?.[1] ?? null; } catch { return null; }
}

/** Lê o JSON de `GET /api/swipes/<id>/content`. Tolerante: campos ausentes viram nulo; sem `content` é erro. */
export function lerConteudo(json: unknown): Conteudo {
  const raiz = objeto(json);
  const c = objeto(raiz?.content);
  if (!c) throw new ConteudoInvalido("Resposta do Swipe Offers sem o campo content");

  const funilOriginal = texto(c.funnelUrl);
  const links: LinksOferta = {
    funilUrl: funilOriginal ? limparFunilUrl(funilOriginal) : null,
    funilUrlOriginal: funilOriginal,
    checkoutUrl: texto(c.checkoutUrl),
    libraryUrl: texto(c.libraryUrl),
    libraryPageId: texto2(c.libraryPageId),
    libraryUrlCanonica: texto(c.libraryUrlCanonica),
    contentUrl: texto(c.contentUrl),
  };

  const previews = objeto(c.previews) ?? {};
  const pastas = objeto(c.folders) ?? {};
  const arquivos: ArquivoOrigem[] = [];
  for (const [pasta, lista] of Object.entries(pastas)) {
    if (!Array.isArray(lista)) continue;
    const usados = new Set<string>();
    for (const item of lista) {
      const url = texto(item);
      if (!url) continue;
      const base = nomeSeguro(nomeDoArquivo(url));
      // Dois arquivos com o mesmo nome na pasta: o segundo ganha " (2)" antes da extensão.
      let nome = base;
      for (let n = 2; usados.has(nome); n++) nome = base.replace(/(\.[^.]+)?$/, ` (${n})$1`);
      usados.add(nome);
      const p = objeto(previews[idDoArquivo(url) ?? ""]);
      arquivos.push({
        pasta: nomeSeguro(pasta), nome, tipo: tipoDoArquivo(nome), urlOrigem: tirarK(url), urlDownload: url,
        preview: p ? { poster: texto(p.poster), gif: texto(p.gif), thumb: texto(p.thumb) } : null,
      });
    }
  }
  return { links, arquivos };
}

/** Título a partir do JSON de `/publico` (formato desconhecido): tenta os nomes de campo comuns. */
export function tituloDoPublico(publico: unknown): string | null {
  const raiz = objeto(publico);
  if (!raiz) return null;
  for (const cand of [raiz, objeto(raiz.swipe), objeto(raiz.swipeFile), objeto(raiz.data), objeto(raiz.content)]) {
    if (!cand) continue;
    for (const k of ["title", "titulo", "name", "nome"]) {
      const t = texto(cand[k]);
      if (t) return t.slice(0, 200);
    }
  }
  return null;
}
