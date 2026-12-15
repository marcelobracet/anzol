import type { QuizDocument } from "@/features/quiz/document/schema";
import { LOCALES, type CURRENCIES, type QuizRecord, type Result } from "@/features/quiz/types";
import { newId } from "@/features/steps/shared/primitives";
import type { Captura } from "./captura";
import type { CapturaRepository } from "./capturas";
import { lerCaptura } from "./copiar";
import { mapearCaptura } from "./mapear";
import type { ResultadoEnvio } from "./subir-midias";
import { traduzirSePreciso, tradutorNulo, type Tradutor } from "./traduzir";

// Criar um quiz novo a partir de uma captura. Usado pelo Studio (/importar) e pelo criar_quiz do MCP:
// o mapeamento, a tradução e a escolha de idioma, slug e moeda são os mesmos nos dois.

/** es-419 é o padrão, mas o Studio ainda não tem esse locale: grava o mais próximo (es-MX). */
export const IDIOMAS_DO_QUIZ = ["es-419", ...LOCALES] as const;
const LOCALE_OF: Record<string, (typeof LOCALES)[number]> = { "es-419": "es-MX" };
const CURRENCY_OF: Partial<Record<(typeof LOCALES)[number], (typeof CURRENCIES)[number]>> = {
  "pt-BR": "BRL", "pt-PT": "EUR", "es-MX": "MXN", "es-AR": "ARS", "es-CO": "COP", "es-CL": "CLP", "es-PE": "PEN",
  "es-ES": "EUR", "en-GB": "GBP", "de-DE": "EUR", "fr-FR": "EUR", "it-IT": "EUR",
};

export function idiomaDoQuiz(idioma: string | undefined): { idioma: string; locale: (typeof LOCALES)[number]; currency: (typeof CURRENCIES)[number]; aviso: string | null } {
  const pedido = idioma ?? "es-419";
  const locale = LOCALE_OF[pedido] ?? (pedido as (typeof LOCALES)[number]);
  return {
    idioma: pedido,
    locale,
    currency: CURRENCY_OF[locale] ?? "USD",
    aviso: pedido !== locale ? `Idioma ${pedido} gravado como ${locale} (o Studio ainda não tem ${pedido}).` : null,
  };
}

export function slugDoNome(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return `${base || "quiz"}-${newId().slice(0, 6)}`;
}

export type ResumoImportacao = {
  origem: "captura";
  etapas: number;
  igual: number;
  adaptada: number;
  sem_suporte: number;
  marcacoes: number;
  avisos: string[];
};

export type RascunhoDaCaptura = { documento: QuizDocument; importacao: ResumoImportacao };

/** Traduz (se pedido e preciso), sobe as imagens e mapeia a captura em etapas. `mapearCaptura` pode lançar; quem chama decide o erro. */
export async function montarRascunhoDaCaptura(
  deps: { subirMidias(captura: Captura, capturaId: string): Promise<ResultadoEnvio>; tradutor?: Tradutor },
  captura: Captura,
  capturaId: string,
  opcoes: { idioma?: string; ramos?: "marcar" | "ignorar" } = {},
): Promise<RascunhoDaCaptura> {
  const traduzida = await traduzirSePreciso(captura, opcoes.idioma, deps.tradutor ?? tradutorNulo);
  const envio = await deps.subirMidias(traduzida.captura, capturaId);
  const mapa = mapearCaptura(traduzida.captura, { midias: envio.midias, ramos: opcoes.ramos });
  const conta = (s: string) => mapa.relatorio.filter((r) => r.situacao === s).length;
  return {
    documento: mapa.documento,
    importacao: {
      origem: "captura",
      etapas: mapa.relatorio.length,
      igual: conta("igual"),
      adaptada: conta("adaptada"),
      sem_suporte: conta("sem_suporte"),
      marcacoes: mapa.relatorio.reduce((n, r) => n + r.marcacoes.length, 0),
      avisos: [...traduzida.avisos, ...envio.avisos, ...mapa.avisos],
    },
  };
}

type CriarQuiz = (input: unknown, user: string, document: QuizDocument) => Promise<Result<QuizRecord>>;

/** Tenta de novo com outro slug se o gerado já existe. */
export async function criarQuizComSlug(create: CriarQuiz, args: { nome: string; locale: string; currency: string }, autor: string, documento: QuizDocument): Promise<Result<QuizRecord>> {
  let criado: Result<QuizRecord> | null = null;
  for (let tentativa = 0; tentativa < 3 && !criado?.success; tentativa++) {
    criado = await create({ name: args.nome, slug: slugDoNome(args.nome), locale: args.locale, currency: args.currency }, autor, documento);
    if (!criado.success && criado.error !== "Esse slug já está em uso") break;
  }
  return criado ?? { success: false, error: "Não foi possível criar" };
}

export type NovoQuizDeps = {
  capturas: CapturaRepository;
  quizzes: { create: CriarQuiz };
  subirMidias(captura: Captura, capturaId: string): Promise<ResultadoEnvio>;
  tradutor?: Tradutor;
};
export type NovoQuizInput = {
  capturaId: string;
  nome: string;
  idioma?: string;
  /** "ramificar" mantém as telas de ramo ocultas e marcadas; "encaixar" põe tudo na ordem. */
  modo: "ramificar" | "encaixar";
  autor: string;
};
export type NovoQuizResultado = { quizId: string; revisao: number; importacao: ResumoImportacao; avisos: string[] };

export async function criarQuizDeCaptura(deps: NovoQuizDeps, input: NovoQuizInput): Promise<Result<NovoQuizResultado>> {
  const nome = input.nome.trim();
  if (!nome || nome.length > 120) return { success: false, error: "Dê um nome ao quiz (até 120 caracteres)" };
  const lida = await lerCaptura(deps.capturas, input.capturaId);
  if (!lida.success) return { success: false, error: lida.error };

  let rascunho: RascunhoDaCaptura;
  try {
    rascunho = await montarRascunhoDaCaptura(deps, lida.data.dados, input.capturaId, { idioma: input.idioma, ramos: input.modo === "encaixar" ? "ignorar" : "marcar" });
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
  const lingua = idiomaDoQuiz(input.idioma);
  const criado = await criarQuizComSlug(deps.quizzes.create, { nome, locale: lingua.locale, currency: lingua.currency }, input.autor, rascunho.documento);
  if (!criado.success) return criado;

  await deps.capturas.ligarQuiz(input.capturaId, criado.data.id);
  const avisos = [...(lingua.aviso ? [lingua.aviso] : [])];
  if (lida.data.quizAnterior && lida.data.quizAnterior !== criado.data.id) avisos.push(`A captura estava ligada a outro quiz; agora está ligada a este.`);
  return { success: true, data: { quizId: criado.data.id, revisao: criado.data.draftRevision, importacao: rascunho.importacao, avisos } };
}
