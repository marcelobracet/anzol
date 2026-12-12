// Funções puras de limpeza: URL do funil, nome de arquivo, id do swipe file.

const PARAMS_RASTREIO = /^(utm_.*|fbclid|sw|site_source_name|placement|step)$/i;

/** Tira utm_*, fbclid, sw, site_source_name, placement, step e parâmetros com {{...}} (macros do Meta). Sem fragmento. */
export function limparFunilUrl(u: string): string {
  let url: URL;
  try { url = new URL(u); } catch { return u; }
  if (!/^https?:$/.test(url.protocol)) return u;
  for (const [k, v] of [...url.searchParams.entries()]) {
    if (PARAMS_RASTREIO.test(k) || /\{\{.*\}\}/.test(v) || /\{\{.*\}\}/.test(k)) url.searchParams.delete(k);
  }
  url.hash = "";
  return url.toString();
}

/** Tira só o parâmetro `k` (token da sessão do Swipe Offers) de uma URL de arquivo. */
export function tirarK(u: string): string {
  try {
    const url = new URL(u);
    url.searchParams.delete("k");
    return url.toString();
  } catch { return u; }
}

/** Último segmento do path, decodificado. Ex.: `.../AD%2001.mp4?k=x` -> `AD 01.mp4`. */
export function nomeDoArquivo(u: string): string {
  let path: string;
  try { path = new URL(u).pathname; } catch { path = u.split(/[?#]/)[0]; }
  const ultimo = path.split("/").filter(Boolean).pop() ?? "arquivo";
  try { return decodeURIComponent(ultimo); } catch { return ultimo; }
}

/** Nome seguro para chave de armazenamento / pasta local: sem separadores, sem caracteres de controle. */
export function nomeSeguro(nome: string): string {
  const limpo = nome.replace(/[\\/\u0000-\u001f<>:"|?*]/g, "_").replace(/^\.+/, "_").trim();
  return limpo || "arquivo";
}

const TIPOS: Record<string, string> = {
  mp4: "video", mov: "video", webm: "video", m4v: "video", mkv: "video", avi: "video",
  jpg: "imagem", jpeg: "imagem", png: "imagem", webp: "imagem", gif: "imagem", avif: "imagem", svg: "imagem",
  mp3: "audio", m4a: "audio", wav: "audio", ogg: "audio", aac: "audio",
  pdf: "documento", doc: "documento", docx: "documento", txt: "documento", xls: "documento", xlsx: "documento", ppt: "documento", pptx: "documento", zip: "documento",
};
export function tipoDoArquivo(nome: string): string {
  const ext = nome.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  return TIPOS[ext] ?? "outro";
}

const ID_SWIPE = /^[A-Za-z0-9_-]{6,64}$/;
/** `https://www.swipeoffers.com.br/swipe-files/<id>` -> id; qualquer outra coisa -> null. */
export function idDoSwipe(link: string): string | null {
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  if (url.hostname !== "www.swipeoffers.com.br" && url.hostname !== "swipeoffers.com.br") return null;
  const m = url.pathname.match(/^\/swipe-files\/([^/]+)\/?$/);
  return m && ID_SWIPE.test(m[1]) ? m[1] : null;
}

export const urlDoSwipe = (id: string) => `https://www.swipeoffers.com.br/swipe-files/${id}`;
