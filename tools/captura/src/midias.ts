import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { APIRequestContext } from "playwright-core";
import { ehCheckout, ehRastreio, limparUrl } from "./sanitizar.ts";

export type Tipo = "imagem" | "gif" | "video" | "lottie" | "fonte";

export function classificar(url: string, contentType = ""): Tipo | null {
  const u = url.split("?")[0].toLowerCase();
  const ct = contentType.toLowerCase();
  if (u.endsWith(".gif") || ct.includes("image/gif")) return "gif";
  if (u.endsWith(".lottie") || /lottie/.test(u) || ct.includes("lottie")) return "lottie";
  if (/\.(mp4|webm|mov|m3u8)$/.test(u) || ct.startsWith("video/") || ct.includes("mpegurl")) return "video";
  if (/\.(woff2?|ttf|otf)$/.test(u) || ct.includes("font")) return "fonte";
  if (/\.(png|jpe?g|webp|avif|svg|ico)$/.test(u) || ct.startsWith("image/")) return "imagem";
  return null;
}

const EXT_POR_CT: Record<string, string> = { "image/svg+xml": "svg", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "font/woff2": "woff2", "font/woff": "woff", "application/json": "json" };

export interface Baixado { arquivo: string; bytes: number }

/** Baixa uma mídia para arquivos/, com nome pelo hash do conteúdo. Lança se passar do limite. */
export async function baixar(req: APIRequestContext, url: string, pasta: string, limiteBytes: number): Promise<Baixado> {
  if (ehCheckout(url) || ehRastreio(url)) throw new Error("URL de checkout/rastreamento não é baixada");
  const r = await req.get(limparUrl(url), { timeout: 15000, maxRedirects: 3 });
  if (!r.ok()) throw new Error(`HTTP ${r.status()}`);
  const declarado = Number(r.headers()["content-length"] ?? 0);
  if (declarado > limiteBytes) throw new Error(`maior que o limite (${declarado} bytes)`);
  const corpo = await r.body();
  if (corpo.length > limiteBytes) throw new Error(`maior que o limite (${corpo.length} bytes)`);
  const hash = createHash("sha256").update(corpo).digest("hex").slice(0, 16);
  const ct = (r.headers()["content-type"] ?? "").split(";")[0].trim();
  const ext = (new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? EXT_POR_CT[ct] ?? "bin").toLowerCase();
  const nome = `${hash}.${ext}`;
  await mkdir(pasta, { recursive: true });
  await writeFile(join(pasta, nome), corpo);
  return { arquivo: `arquivos/${nome}`, bytes: corpo.length };
}
