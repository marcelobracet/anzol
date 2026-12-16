import type { Result } from "@/features/quiz/types";

// Validação do que o Studio manda para a fila `capturas` (mesmos limites que o worker em tools/captura aceita).

export const IDIOMA_PADRAO = "es-419";
export const IDIOMAS_IMPORTACAO = [
  { valor: "es-419", rotulo: "Espanhol neutro · LATAM (es-419)" },
  { valor: "es-MX", rotulo: "Espanhol · México (es-MX)" },
  { valor: "es-CO", rotulo: "Espanhol · Colômbia (es-CO)" },
  { valor: "en-US", rotulo: "Inglês · EUA (en-US)" },
  { valor: "pt-BR", rotulo: "Português · Brasil (pt-BR)" },
] as const;
export const IDIOMAS_VALIDOS: ReadonlySet<string> = new Set(IDIOMAS_IMPORTACAO.map((i) => i.valor));

export const LIMITES_PADRAO = { maxTelas: 60, maxCaminhos: 200, maxArquivoMb: 10 } as const;
const TETO = { maxTelas: 60, maxCaminhos: 500, maxArquivoMb: 50 } as const;
export type LimitesCaptura = { maxTelas: number; maxCaminhos: number; maxArquivoMb: number };

export type PedidoCaptura = { url: string; idioma: string; nomeInterno: string | null; limites: LimitesCaptura };

/** Só https com host público. Endereços locais e IPs ficam de fora (o navegador do worker roda na nossa VPS). */
export function validarLinkFunil(valor: unknown): Result<string> {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (!texto) return { success: false, error: "Cole o link da primeira tela do quiz" };
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return { success: false, error: "Isso não parece um link. Cole o endereço completo, com https://" };
  }
  if (url.protocol !== "https:") return { success: false, error: "O link precisa começar com https://" };
  if (url.username || url.password) return { success: false, error: "O link não pode ter usuário e senha" };
  const host = url.hostname.toLowerCase();
  const ip = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":") || host.startsWith("[");
  if (ip || host === "localhost" || !host.includes(".") || /\.(local|internal|localhost|test)$/.test(host)) {
    return { success: false, error: "Use o endereço público do quiz (não vale localhost nem IP)" };
  }
  if (texto.length > 2000) return { success: false, error: "O link é grande demais" };
  return { success: true, data: url.toString() };
}

function inteiro(valor: unknown, padrao: number, teto: number, rotulo: string): Result<number> {
  if (valor === undefined || valor === null || valor === "") return { success: true, data: padrao };
  const n = typeof valor === "number" ? valor : Number(String(valor).trim());
  if (!Number.isInteger(n) || n < 1 || n > teto) return { success: false, error: `${rotulo}: use um número inteiro de 1 a ${teto}` };
  return { success: true, data: n };
}

export function validarPedidoCaptura(entrada: { url?: unknown; idioma?: unknown; nome?: unknown; maxTelas?: unknown; maxCaminhos?: unknown; maxArquivoMb?: unknown }): Result<PedidoCaptura> {
  const url = validarLinkFunil(entrada.url);
  if (!url.success) return url;
  const idioma = typeof entrada.idioma === "string" && entrada.idioma ? entrada.idioma : IDIOMA_PADRAO;
  if (!IDIOMAS_VALIDOS.has(idioma)) return { success: false, error: "Idioma não disponível" };
  const nome = typeof entrada.nome === "string" ? entrada.nome.trim() : "";
  if (nome.length > 120) return { success: false, error: "O nome interno tem no máximo 120 caracteres" };
  const telas = inteiro(entrada.maxTelas, LIMITES_PADRAO.maxTelas, TETO.maxTelas, "Máx. de telas");
  if (!telas.success) return telas;
  const caminhos = inteiro(entrada.maxCaminhos, LIMITES_PADRAO.maxCaminhos, TETO.maxCaminhos, "Máx. de caminhos");
  if (!caminhos.success) return caminhos;
  const mb = inteiro(entrada.maxArquivoMb, LIMITES_PADRAO.maxArquivoMb, TETO.maxArquivoMb, "Máx. por arquivo");
  if (!mb.success) return mb;
  return {
    success: true,
    data: { url: url.data, idioma, nomeInterno: nome || null, limites: { maxTelas: telas.data, maxCaminhos: caminhos.data, maxArquivoMb: mb.data } },
  };
}

/** "nutribebe.com.br/metodo/" para títulos. */
export function enderecoCurto(url: string): string {
  try {
    const u = new URL(url);
    const caminho = u.pathname === "/" ? "" : u.pathname;
    return `${u.hostname.replace(/^www\./, "")}${caminho}`;
  } catch {
    return url;
  }
}
