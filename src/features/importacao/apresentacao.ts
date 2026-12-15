import type { Step } from "@/features/steps/schema";
import type { Captura } from "./captura";
import type { CapturaLinha, StatusCaptura } from "./fila";
import type { ItemRelatorio } from "./mapear";

// Textos e contas da tela Importar funil. Sem dependência de React nem de banco: testável.

export const STATUS_LABEL: Record<StatusCaptura, string> = {
  na_fila: "Na fila",
  capturando: "Em andamento",
  pronta: "Captura pronta",
  parou_no_limite: "Parou no limite",
  falhou: "Falhou",
  cancelada: "Cancelada",
};

export const TIPO_LABEL: Record<Step["type"], string> = {
  question: "Pergunta",
  info: "Informação",
  socialProof: "Prova social",
  loading: "Carregamento",
  leadForm: "Captura de lead",
  result: "Resultado",
  vsl: "Vídeo (VSL)",
  offerTimer: "Oferta com contagem",
  blocks: "Blocos",
};
export const tipoLabel = (tipo: string) => TIPO_LABEL[tipo as Step["type"]] ?? tipo;

export type TipoMarca = "img" | "trocar" | "sem";
export type Marca = { tipo: TipoMarca; texto: string; rotulo: string };

/** "[IMG: 03-mamas]" → img; "[TROCAR: ...]" → trocar; "[SEM EQUIVALENTE: ...]" → sem. */
export function classificarMarca(texto: string): Marca {
  const t = texto.trim();
  if (t.startsWith("[SEM EQUIVALENTE")) return { tipo: "sem", texto: t, rotulo: "[SEM EQUIVALENTE]" };
  if (t.startsWith("[TROCAR")) return { tipo: "trocar", texto: t, rotulo: "[TROCAR]" };
  return { tipo: "img", texto: t, rotulo: "[IMG]" };
}

/** Marcações de uma etapa, sem repetir o mesmo tipo (a tabela mostra um chip por tipo). */
export function marcasDaEtapa(marcacoes: readonly string[]): Marca[] {
  const vistos = new Set<TipoMarca>();
  const lista: Marca[] = [];
  for (const m of marcacoes) {
    const marca = classificarMarca(m);
    if (vistos.has(marca.tipo)) continue;
    vistos.add(marca.tipo);
    lista.push(marca);
  }
  return lista;
}

export type LinhaResultado = {
  numero: number;
  telaId: string;
  titulo: string;
  tipo: string;
  tipoRotulo: string;
  opcoes: number | null;
  midia: string;
  marcas: Marca[];
  /** A tela some do rascunho (ex.: resultado de ramo fundido como variante). */
  fundida: boolean;
  /** Só aparece em parte dos caminhos. */
  ramo: boolean;
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Resumo da mídia de uma tela: "1 imagem", "3 imagens", "1 GIF", "1 vídeo". */
export function midiaLabel(captura: Captura, telaId: string): string {
  const tela = captura.telas.find((t) => t.id === telaId);
  if (!tela) return "";
  const midias = captura.midias.filter((m) => tela.midias.includes(m.url) || m.telas.includes(tela.id));
  const conta = (tipo: string) => midias.filter((m) => m.tipo === tipo).length;
  const partes = [
    conta("imagem") ? plural(conta("imagem"), "imagem", "imagens") : "",
    conta("gif") ? plural(conta("gif"), "GIF", "GIFs") : "",
    conta("video") ? plural(conta("video"), "vídeo", "vídeos") : "",
    conta("lottie") ? plural(conta("lottie"), "animação", "animações") : "",
  ].filter(Boolean);
  return partes.join(", ");
}

/** Une as telas da captura ao relatório do mapeamento: o que cada tela vira no Anzol e o que fica marcado. */
export function linhasDoResultado(captura: Captura, relatorio: readonly ItemRelatorio[]): LinhaResultado[] {
  const porTela = new Map(relatorio.map((r) => [r.telaId, r]));
  return captura.telas.map((tela, i) => {
    const item = porTela.get(tela.id);
    const opcoes = tela.clicaveis.filter((c) => c.destino === "interno").length;
    return {
      numero: i + 1,
      telaId: tela.id,
      titulo: (tela.textos[0] ?? tela.titulo ?? "").trim() || `Tela ${i + 1}`,
      tipo: item?.tipo ?? "",
      tipoRotulo: item ? tipoLabel(item.tipo) : "Vira variante do resultado",
      opcoes: item?.tipo === "question" ? opcoes : null,
      midia: midiaLabel(captura, tela.id),
      marcas: item ? marcasDaEtapa(item.marcacoes) : [],
      fundida: !item,
      ramo: !!item?.marcacoes.some((m) => m.startsWith("[SEM EQUIVALENTE: ramo")),
    };
  });
}

export type ContagemMarcas = Record<TipoMarca, number>;
export function contarMarcas(relatorio: readonly ItemRelatorio[]): ContagemMarcas {
  const c: ContagemMarcas = { img: 0, trocar: 0, sem: 0 };
  for (const r of relatorio) for (const m of r.marcacoes) c[classificarMarca(m).tipo]++;
  return c;
}

/** Quantas telas só aparecem em parte dos caminhos (ramificações). */
export const contarRamos = (relatorio: readonly ItemRelatorio[]) => relatorio.filter((r) => r.marcacoes.some((m) => m.startsWith("[SEM EQUIVALENTE: ramo"))).length;

export function tempoDecorrido(desde: string | null, agora: Date): string {
  if (!desde) return "";
  const seg = Math.max(0, Math.round((agora.getTime() - new Date(desde).getTime()) / 1000));
  if (seg < 60) return `${seg} s`;
  const min = Math.floor(seg / 60);
  if (min < 60) return `${min} min ${String(seg % 60).padStart(2, "0")} s`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

// ---- worker parado ----

/** Na fila há mais que isto sem ninguém pegar: provavelmente os dois workers estão fora do ar. */
export const FILA_PARADA_MIN = 3;
/** O worker bate a cada tela e a cada 30 s; sem sinal há mais que isto, algo travou (o banco só devolve à fila aos 3 min). */
export const SEM_BATIMENTO_MIN = 2;

const minutos = (desde: string | null, agora: Date) => (desde ? (agora.getTime() - new Date(desde).getTime()) / 60_000 : 0);

export type AvisoWorker = { tipo: "fila_parada" | "sem_batimento"; mensagem: string } | null;

/** Aviso de "worker parado": captura esperando na fila há tempo demais, ou capturando sem sinal de vida. */
export function avisoDoWorker(c: Pick<CapturaLinha, "status" | "criadoEm" | "batimentoEm" | "pegoEm" | "worker">, agora: Date): AvisoWorker {
  if (c.status === "na_fila" && minutos(c.criadoEm, agora) >= FILA_PARADA_MIN) {
    return {
      tipo: "fila_parada",
      mensagem: `Ninguém pegou esta captura há ${Math.floor(minutos(c.criadoEm, agora))} min. O worker de captura (nas VPS) pode estar parado. Quando ele voltar, a captura começa sozinha; você também pode cancelar e tentar de novo.`,
    };
  }
  if (c.status === "capturando" && minutos(c.batimentoEm ?? c.pegoEm, agora) >= SEM_BATIMENTO_MIN) {
    return {
      tipo: "sem_batimento",
      mensagem: `Sem sinal do worker${c.worker ? ` (${c.worker})` : ""} há ${Math.floor(minutos(c.batimentoEm ?? c.pegoEm, agora))} min. Se continuar assim, a captura volta para a fila sozinha.`,
    };
  }
  return null;
}

export const emAndamento = (status: StatusCaptura) => status === "na_fila" || status === "capturando";
export const capturaPronta = (status: StatusCaptura) => status === "pronta" || status === "parou_no_limite";

// ---- passos (1 Link, 2 Captura, 3 Resultado, 4 Rascunho) ----

export const PASSOS = ["Link", "Captura", "Resultado", "Rascunho"] as const;

/** Passo atual (1 a 4) de uma captura; 0 = sem captura ainda (tela do link). */
export function passoAtual(c: Pick<CapturaLinha, "status" | "quizId"> | null): number {
  if (!c) return 1;
  if (emAndamento(c.status)) return 2;
  if (capturaPronta(c.status)) return c.quizId ? 4 : 3;
  return 2;
}

/** "Telas: 5 · limite 40" etc. */
export function limiteLabel(limite: number | undefined, padrao: number): string {
  return `limite ${limite ?? padrao}`;
}

/** Linha do "Agora" para cada tela que chegou: "Tela 3 · Prova social · 2 imagens". */
export function linhaAoVivo(numero: number, tipo: string | null, titulo: string, nMidias: number): string {
  const partes = [`Tela ${numero}`, tipo ?? titulo.slice(0, 60)];
  if (nMidias) partes.push(plural(nMidias, "mídia", "mídias"));
  return partes.join(" · ");
}

export const ehIdCaptura = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/** Palpite de tipo para uma tela que acabou de chegar (o mapeamento de verdade só roda quando a captura termina). */
export function tipoAoVivo(tela: Pick<Captura["telas"][number], "campos" | "clicaveis" | "midias">): string {
  if (tela.campos.some((c) => c.tag !== "button")) return "Formulário";
  const opcoes = tela.clicaveis.filter((c) => c.destino === "interno").length;
  if (opcoes >= 2) return "Pergunta";
  if (tela.clicaveis.some((c) => c.destino === "checkout")) return "Resultado";
  return "Informação";
}

/** Mídias distintas já vistas nas telas que chegaram. */
export const contarMidias = (telas: readonly Pick<Captura["telas"][number], "midias">[]) => new Set(telas.flatMap((t) => t.midias)).size;
