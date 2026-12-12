import { createHash, createHmac } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, stat } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";

/** Onde prints, mídias e o captura.json ficam depois da captura. O R2 entra como outra implementação. */
export interface Armazenamento {
  /** Guarda o arquivo local sob `chave` (ex.: `capturas/<capturaId>/prints/001-x.png`) e devolve onde ficou. */
  guardar(chave: string, arquivoLocal: string): Promise<string>;
}

/** Copia para uma pasta local e devolve o caminho absoluto. */
export class ArmazenamentoLocal implements Armazenamento {
  constructor(private raiz: string) {}
  async guardar(chave: string, arquivoLocal: string): Promise<string> {
    const destino = resolve(join(this.raiz, chave));
    if (!destino.startsWith(resolve(this.raiz) + sep)) throw new Error(`chave fora da pasta de armazenamento: ${chave}`);
    await mkdir(dirname(destino), { recursive: true });
    await copyFile(arquivoLocal, destino);
    return destino;
  }
}

export type ConfigR2 = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Domínio público do bucket (R2_PUBLIC_BASE_URL), ex.: https://media.seudominio.com */
  publicBaseUrl: string;
};

const TIPOS: Record<string, string> = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".json": "application/json", ".pdf": "application/pdf", ".zip": "application/zip", ".txt": "text/plain; charset=utf-8", ".html": "text/html; charset=utf-8",
};
export const tipoDoArquivo = (nome: string): string => TIPOS[extname(nome).toLowerCase()] ?? "application/octet-stream";

// RFC 3986: encodeURIComponent deixa passar !'()*, que a AWS exige codificados.
const codificar = (v: string) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const hmac = (chave: string | Buffer, v: string) => createHmac("sha256", chave).update(v).digest();

/**
 * AWS Signature V4 por header (o R2 fala o protocolo do S3). Payload `UNSIGNED-PAYLOAD`, então o arquivo
 * não precisa ser lido para assinar. Headers assinados: content-type, host, x-amz-content-sha256, x-amz-date.
 */
export function assinarPut(o: { url: string; contentType: string; accessKeyId: string; secretAccessKey: string; data: Date; regiao?: string }): Record<string, string> {
  const alvo = new URL(o.url);
  const regiao = o.regiao ?? "auto";
  const amzDate = o.data.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dia = amzDate.slice(0, 8);
  const escopo = `${dia}/${regiao}/s3/aws4_request`;
  const caminho = alvo.pathname.split("/").map((p) => codificar(decodeURIComponent(p))).join("/");
  const headers: Record<string, string> = { "content-type": o.contentType, host: alvo.host, "x-amz-content-sha256": "UNSIGNED-PAYLOAD", "x-amz-date": amzDate };
  const nomes = Object.keys(headers).sort();
  const canonico = ["PUT", caminho, "", ...nomes.map((n) => `${n}:${headers[n]}`), "", nomes.join(";"), "UNSIGNED-PAYLOAD"].join("\n");
  const aAssinar = ["AWS4-HMAC-SHA256", amzDate, escopo, sha256(canonico)].join("\n");
  const chaveAssinatura = ["s3", "aws4_request"].reduce((k, p) => hmac(k, p), hmac(hmac(`AWS4${o.secretAccessKey}`, dia), regiao));
  const assinatura = createHmac("sha256", chaveAssinatura).update(aAssinar).digest("hex");
  return {
    "Content-Type": headers["content-type"],
    "x-amz-content-sha256": "UNSIGNED-PAYLOAD",
    "x-amz-date": amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${o.accessKeyId}/${escopo}, SignedHeaders=${nomes.join(";")}, Signature=${assinatura}`,
  };
}

/** Lê as R2_* do ambiente (mesmos nomes do app). Devolve null se faltar alguma. */
export function configR2DoAmbiente(env: Record<string, string | undefined> = process.env): ConfigR2 | null {
  const { R2_ACCOUNT_ID: accountId, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: bucket, R2_PUBLIC_BASE_URL: publicBaseUrl } = env;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicBaseUrl) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket, publicBaseUrl };
}

/**
 * Envia para o R2 com PUT (S3 + SigV4, sem SDK). O arquivo vai em stream do disco com Content-Length,
 * então não passa inteiro pela memória. Devolve a URL pública `R2_PUBLIC_BASE_URL/<chave>`; as ofertas
 * ignoram esse retorno e gravam só a chave (o app gera link assinado, o arquivo é privado).
 */
export class ArmazenamentoR2 implements Armazenamento {
  constructor(private cfg: ConfigR2, private http: typeof fetch = fetch, private agora: () => Date = () => new Date()) {}

  async guardar(chave: string, arquivoLocal: string): Promise<string> {
    if (chave.startsWith("/") || chave.split("/").includes("..")) throw new Error(`chave inválida para o R2: ${chave}`);
    const { size } = await stat(arquivoLocal);
    const url = `https://${this.cfg.accountId}.r2.cloudflarestorage.com/${this.cfg.bucket}/${chave.split("/").map(codificar).join("/")}`;
    const headers = assinarPut({ url, contentType: tipoDoArquivo(chave), accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey, data: this.agora() });
    const corpo = Readable.toWeb(createReadStream(arquivoLocal)) as ReadableStream;
    let res: Response;
    try {
      res = await this.http(url, { method: "PUT", headers: { ...headers, "Content-Length": String(size) }, body: corpo, duplex: "half" } as RequestInit);
    } catch (e) {
      throw new Error(`R2: falha de rede ao enviar ${chave}: ${(e as Error).message}`);
    }
    if (!res.ok) {
      const detalhe = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
      throw new Error(`R2: PUT ${chave} respondeu HTTP ${res.status}${detalhe ? ` (${detalhe})` : ""}`);
    }
    return `${this.cfg.publicBaseUrl.replace(/\/+$/, "")}/${chave.split("/").map(codificar).join("/")}`;
  }
}
