import "server-only";
import { cloudinarySignature, type CloudinaryCredentials } from "@/features/media/sign-upload";
import type { Captura } from "./captura";
import type { MidiaAnzol } from "./etapas";

// Envia as imagens da captura ao Cloudinary pela URL (o Cloudinary baixa o arquivo, não o nosso servidor)
// e devolve o mapa URL da captura → mídia do Anzol, pronto para mapearCaptura(captura, { midias }).
// Uma imagem que falha vira aviso: o rascunho continua, com a marcação [IMG] no lugar.

const FOLDER = "anzol/importacao";
const ALLOWED_FORMATS = "jpg,jpeg,png,webp,gif";
const SIMULTANEOS = 4;
const MAX_IMAGENS = 60;

type RespostaCloudinary = { public_id?: string; width?: number; height?: number; error?: { message?: string } };
export type ResultadoEnvio = { midias: Map<string, MidiaAnzol>; avisos: string[] };

export async function subirMidias(
  captura: Captura,
  credenciais: CloudinaryCredentials,
  opcoes: { fetch?: typeof fetch; agora?: () => number; pasta?: string } = {},
): Promise<ResultadoEnvio> {
  const enviar = opcoes.fetch ?? fetch;
  const agora = opcoes.agora ?? (() => Math.floor(Date.now() / 1000));
  const pasta = opcoes.pasta ?? FOLDER;
  const avisos: string[] = [];
  const midias = new Map<string, MidiaAnzol>();

  const imagens = captura.midias.filter((m) => (m.tipo === "imagem" || m.tipo === "gif") && m.url.startsWith("https://"));
  if (imagens.length > MAX_IMAGENS) avisos.push(`${imagens.length} imagens na captura; foram enviadas as ${MAX_IMAGENS} primeiras`);
  const fila = imagens.slice(0, MAX_IMAGENS);

  const subirUma = async (midia: (typeof fila)[number]) => {
    const timestamp = agora();
    const params = { timestamp, folder: pasta, allowed_formats: ALLOWED_FORMATS };
    const corpo = new FormData();
    corpo.set("file", midia.url);
    corpo.set("api_key", credenciais.apiKey);
    corpo.set("timestamp", String(timestamp));
    corpo.set("folder", pasta);
    corpo.set("allowed_formats", ALLOWED_FORMATS);
    corpo.set("signature", cloudinarySignature(params, credenciais.apiSecret));
    try {
      const resposta = await enviar(`https://api.cloudinary.com/v1_1/${credenciais.cloudName}/image/upload`, { method: "POST", body: corpo });
      const json = (await resposta.json()) as RespostaCloudinary;
      if (!resposta.ok || !json.public_id || !json.width || !json.height) {
        avisos.push(`Imagem não enviada (${json.error?.message ?? resposta.status}): ${midia.arquivo ?? midia.url}`);
        return;
      }
      midias.set(midia.url, {
        kind: midia.tipo === "gif" ? "animated" : "image",
        publicId: json.public_id,
        width: json.width,
        height: json.height,
        alt: "",
      });
    } catch (erro) {
      avisos.push(`Imagem não enviada (${erro instanceof Error ? erro.message : "erro de rede"}): ${midia.arquivo ?? midia.url}`);
    }
  };

  // Pool de N trabalhadores puxando da mesma fila: no máximo N envios ao mesmo tempo.
  let proxima = 0;
  const trabalhador = async () => {
    while (proxima < fila.length) await subirUma(fila[proxima++]);
  };
  await Promise.all(Array.from({ length: Math.min(SIMULTANEOS, fila.length) }, trabalhador));
  return { midias, avisos };
}
