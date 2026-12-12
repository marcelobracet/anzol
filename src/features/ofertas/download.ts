import "server-only";
import { presignUrl } from "@/features/media/r2";
import { r2Env } from "@/lib/env";

const VALIDADE_S = 60 * 60;

// O worker guarda os arquivos sob `ofertas/<id>/<pasta>/<nome>`. Hoje o armazenamento do worker é local
// (a VPS); só quando ele escreve no R2 do app é que há o que baixar. OFERTAS_ARQUIVOS_R2=1 diz que é o caso
// (mesmo bucket das credenciais R2_*). Sem isso, ou sem credenciais, o arquivo aparece como indisponível.
export function linkDeDownload(chave: string | null, agora: Date = new Date()): string | null {
  if (!chave || process.env.OFERTAS_ARQUIVOS_R2 !== "1") return null;
  try {
    const env = r2Env();
    return presignUrl({
      method: "GET",
      url: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}/${chave}`,
      region: "auto",
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      date: agora,
      expiresIn: VALIDADE_S,
    });
  } catch {
    return null;
  }
}
