import type { Captura, Tela } from "./captura";

// O que a tela "Tela em tamanho grande" mostra sobre print e mídias, a partir do que o worker já grava.
// Não gravamos ainda o motivo exato de uma falha (ver o PR): aqui só dizemos o que dá para saber.

export type MotivoSemPrint = {
  codigo: "enviando" | "nao_gerado" | "nao_guardado" | "so_no_worker";
  rotulo: string;
  texto: string;
  tom: "andando" | "erro" | "aviso";
};

export const printComLink = (printUrl: string | null): printUrl is string => !!printUrl && /^https:\/\//i.test(printUrl);

/** `null` quando o print existe e tem link. */
export function motivoSemPrint(tela: Pick<Tela, "print">, printUrl: string | null, capturaAndando: boolean): MotivoSemPrint | null {
  if (printComLink(printUrl)) return null;
  if (printUrl) {
    return {
      codigo: "so_no_worker", tom: "aviso", rotulo: "Só no worker",
      texto: "O print foi guardado no disco do worker, não no R2, então o Studio não tem link para ele. Capture de novo com um worker em dia.",
    };
  }
  if (!tela.print) {
    return {
      codigo: "nao_gerado", tom: "erro", rotulo: "Print não gerado",
      texto: "O worker leu os textos desta tela, mas não gerou o print dela.",
    };
  }
  if (capturaAndando) {
    return { codigo: "enviando", tom: "andando", rotulo: "Enviando print", texto: "O print foi gerado e ainda está a caminho do armazenamento." };
  }
  return {
    codigo: "nao_guardado", tom: "erro", rotulo: "Print não guardado",
    texto: "O print foi gerado, mas não chegou ao armazenamento (falha no envio ou worker sem R2).",
  };
}

export type MidiaDaTela = {
  url: string;
  nome: string;
  tipo: string | null;
  bytes: number | null;
  /** `null` = ainda não dá para saber (captura em andamento). */
  baixada: boolean | null;
};

export const nomeDaMidia = (url: string): string => {
  try {
    const p = new URL(url).pathname.split("/").filter(Boolean).pop();
    return p ? decodeURIComponent(p) : url;
  } catch {
    return url.split("/").filter(Boolean).pop() ?? url;
  }
};

/** Mídias da tela. Com o captura.json (captura pronta) sabemos o tipo, o tamanho e se o arquivo foi baixado. */
export function midiasDaTela(tela: Pick<Tela, "midias">, captura: Pick<Captura, "midias"> | null): MidiaDaTela[] {
  return tela.midias.map((url) => {
    const m = captura?.midias.find((x) => x.url === url);
    return { url, nome: nomeDaMidia(url), tipo: m?.tipo ?? null, bytes: m?.bytes ?? null, baixada: captura ? Boolean(m?.arquivo) : null };
  });
}

export function resumoSemPrint(telas: readonly { tela: Pick<Tela, "print">; printUrl: string | null }[], capturaAndando: boolean) {
  const motivos = telas.map((t) => motivoSemPrint(t.tela, t.printUrl, capturaAndando)).filter((m): m is MotivoSemPrint => m !== null);
  return { semPrint: motivos.length, comErro: motivos.filter((m) => m.tom !== "andando").length };
}

export const destinoRotulo = (d: string) => (d === "interno" ? "vai para a próxima tela" : d === "checkout" ? "vai para o checkout" : d === "externo" ? "abre outro site" : "sem destino");

/** Só cores em formato conhecido vão para o `style`: o dado vem de uma página de fora. */
export const corSegura = (c: string) => /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\))$/i.test(c.trim());
