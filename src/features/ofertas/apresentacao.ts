import { MOTIVO_SESSAO_EXPIRADA, type OfertaResumo, type PassoColeta, type StatusOferta } from "./types";

export const STATUS_LABEL: Record<StatusOferta, string> = {
  na_fila: "Na fila",
  coletando: "Coletando",
  pronta: "Pronta",
  parou: "Parou",
  falhou: "Falhou",
  cancelada: "Cancelada",
};

export function tamanhoLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${Math.round(bytes / 1024 / 1024)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
}

/** "Hoje 18:02", "Ontem 21:40" ou "12/12 18:02" (horário de Brasília). */
export function quandoLabel(iso: string, agora: Date = new Date()): string {
  const d = new Date(iso);
  const fmt = (x: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", ...o }).format(x);
  const dia = (x: Date) => fmt(x, { year: "numeric", month: "2-digit", day: "2-digit" });
  const hora = fmt(d, { hour: "2-digit", minute: "2-digit", hour12: false });
  if (dia(d) === dia(agora)) return `Hoje ${hora}`;
  if (dia(d) === dia(new Date(agora.getTime() - 86_400_000))) return `Ontem ${hora}`;
  return `${fmt(d, { day: "2-digit", month: "2-digit" })} ${hora}`;
}

export function haQuantoTempo(iso: string | null, agora: Date = new Date()): string {
  if (!iso) return "agora";
  const min = Math.max(0, Math.round((agora.getTime() - new Date(iso).getTime()) / 60_000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `há ${h} h` : `há ${Math.round(h / 24)} d`;
}

/** Link como o Studio mostra: sem protocolo. */
export function linkCurto(u: string | null | undefined): string {
  if (!u) return "";
  try {
    const url = new URL(u);
    return `${url.host}${url.pathname === "/" ? "" : url.pathname}${url.search}`;
  } catch {
    return u;
  }
}

/** Coluna "Conteúdo" da lista: "7 anúncios · 7 arquivos de funil · quiz capturado". */
export function conteudoLabel(o: OfertaResumo): string {
  if (o.status === "na_fila") return "Esperando um worker";
  if (o.status === "coletando") {
    const { arquivosFeitos, arquivosTotal } = o.progresso;
    return arquivosTotal ? `Baixando ${arquivosFeitos ?? 0} de ${arquivosTotal} arquivos` : "Abrindo a oferta";
  }
  if (o.status === "parou") return o.motivo === MOTIVO_SESSAO_EXPIRADA ? "Sessão do Swipe Offers expirou" : (o.motivo ?? "Parou");
  if (o.status === "falhou") return o.motivo ?? "A coleta falhou";
  if (o.status === "cancelada") return "Cancelada";
  const partes: string[] = [];
  for (const [pasta, n] of Object.entries(o.porPasta)) {
    if (pasta.toUpperCase() === "ADS") partes.push(`${n} ${n === 1 ? "anúncio" : "anúncios"}`);
    else if (pasta.toUpperCase() === "FUNIL") partes.push(`${n} ${n === 1 ? "arquivo" : "arquivos"} de funil`);
    else partes.push(`${n} em ${pasta}`);
  }
  if (o.capturaStatus === "pronta" || o.capturaStatus === "parou_no_limite") partes.push("quiz capturado");
  else if (o.capturaStatus === "na_fila" || o.capturaStatus === "capturando") partes.push("quiz sendo capturado");
  return partes.join(" · ") || "Sem arquivos";
}

export const PASSOS: { passo: PassoColeta; titulo: string }[] = [
  { passo: "abrir", titulo: "Abrir a oferta com a sessão salva" },
  { passo: "ler", titulo: "Ler a lista de arquivos e links" },
  { passo: "baixar", titulo: "Baixar arquivos" },
  { passo: "captura", titulo: "Mandar o funil para a captura de quiz" },
  { passo: "salvar", titulo: "Salvar a ficha" },
];

export type EstadoPasso = "feito" | "agora" | "esperando" | "parou";

/** Estado de cada passo para a tela "Coletando". Na fila: todos esperando. Parou: o passo atual vira "parou". */
export function estadoDosPassos(status: StatusOferta, passoAtual: PassoColeta | undefined): EstadoPasso[] {
  if (status === "na_fila" || !passoAtual) return PASSOS.map(() => "esperando");
  const atual = PASSOS.findIndex((p) => p.passo === passoAtual);
  return PASSOS.map((_, i) => (i < atual ? "feito" : i === atual ? (status === "coletando" ? "agora" : "parou") : "esperando"));
}

export function percentual(feitos: number | undefined, total: number | undefined): number {
  if (!total) return 0;
  return Math.min(100, Math.round(((feitos ?? 0) / total) * 100));
}
