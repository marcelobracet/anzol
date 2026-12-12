import { CURRENCY_OF, LOCALE_OF, slugOf } from "@/features/mcp/write-tools";
import type { PropostaService } from "@/features/propostas/service";
import { DEFAULT_THEME, createEmptyDocument, parseDocument, type QuizDocument } from "@/features/quiz/document/schema";
import type { QuizService } from "@/features/quiz/service";
import { LOCALES, type QuizRecord, type Result } from "@/features/quiz/types";
import type { Media } from "@/features/steps/shared/primitives";
import type { z } from "zod";
import type { Capturada, MidiaCapturada } from "./captura";
import { mapearCaptura, type ItemRelatorio, type ModoNavegacao, type ResultadoMapeamento } from "./mapear";
import { STATUS_IMPORTAVEIS, type CapturaCarregada, type RepositorioDeCapturas } from "./repositorio";
import { traduzirCaptura, type Tradutor } from "./traduzir";

type MediaValue = z.infer<typeof Media>;

/** Guarda as mídias do original no nosso armazenamento (Cloudinary, subpasta `anzol/original/<capturaId>/`). */
export interface SubidorDeMidia {
  subir(midias: MidiaCapturada[], capturaId: string): Promise<Map<string, MediaValue>>;
}
/** Enquanto o upload por URL (`subir_midia_de_url`) não existe: as etapas saem sem mídia, com marcação e aviso. */
export const subidorNulo: SubidorDeMidia = { async subir() { return new Map(); } };

export type ServicoDeps = {
  capturas: RepositorioDeCapturas;
  quizzes: Pick<QuizService, "findById" | "create" | "saveDraft">;
  propostas: Pick<PropostaService, "criar">;
  tradutor: Tradutor;
  subidor?: SubidorDeMidia;
  gerarId?: () => string;
};

export type OpcoesImportacao = { telas?: readonly string[]; modoNavegacao?: ModoNavegacao };
export type ImportadoNovo = { quizId: string; revisao: number; avisos: string[]; relatorio: ItemRelatorio[] };
export type ImportadoProposta = { propostaId: string; revisaoBase: number; itens: number; avisos: string[]; relatorio: ItemRelatorio[] };

const fail = (error: string) => ({ success: false, error }) as const;
const lingua = (l: string) => l.toLowerCase().split("-")[0];

export function createServicoImportacao(deps: ServicoDeps) {
  async function preparar(capturaId: string, idioma: string, opcoes: OpcoesImportacao, modoPadrao: ModoNavegacao): Promise<Result<{ carregada: CapturaCarregada; mapa: ResultadoMapeamento; avisos: string[] }>> {
    const carregada = await deps.capturas.carregar(capturaId);
    if (!carregada) return fail("Captura não encontrada");
    if (!(STATUS_IMPORTAVEIS as readonly string[]).includes(carregada.status)) return fail("A captura ainda não terminou");

    const avisos: string[] = [];
    let captura: Capturada = carregada.captura;
    if (lingua(idioma) !== lingua(captura.idioma.detectado)) {
      try {
        captura = await traduzirCaptura(captura, idioma, deps.tradutor);
      } catch (e) {
        avisos.push(`Tradução falhou, os textos ficaram no idioma original: ${(e as Error).message}`);
      }
    }

    const escolhidas = opcoes.telas ? new Set(opcoes.telas) : null;
    const midias = captura.midias.filter((m) => m.tipo !== "fonte" && captura.telas.some((t) => (!escolhidas || escolhidas.has(t.id)) && t.midias.includes(m.url)));
    const guardadas = await (deps.subidor ?? subidorNulo).subir(midias, capturaId);
    let mapa: ResultadoMapeamento;
    try {
      mapa = mapearCaptura(captura, { telas: opcoes.telas, modoNavegacao: opcoes.modoNavegacao ?? modoPadrao, resolverMidia: (m) => guardadas.get(m.url) ?? null, gerarId: deps.gerarId });
    } catch (e) {
      return fail((e as Error).message);
    }
    if (mapa.etapas.length === 0) return fail("Nenhuma tela para importar");
    return { success: true, data: { carregada, mapa, avisos: [...avisos, ...mapa.avisos] } };
  }

  return {
    /** Cria um quiz novo em rascunho com o funil capturado. Padrão: manter as ramificações (marcadas). */
    async importarComoQuizNovo(capturaId: string, idioma: string, nome: string, autor: string, opcoes: OpcoesImportacao = {}): Promise<Result<ImportadoNovo>> {
      const nomeLimpo = nome.trim();
      if (!nomeLimpo) return fail("Informe o nome do quiz");
      const prep = await preparar(capturaId, idioma, opcoes, "ramificar");
      if (!prep.success) return prep;
      const { carregada, mapa, avisos } = prep.data;

      const raw = { schemaVersion: 1, theme: DEFAULT_THEME, offers: [], settings: mapa.navegacao.settings, tracking: {}, steps: mapa.etapas };
      const doc = parseDocument(raw);
      if (!doc.success) return fail(`O funil mapeado não passou no schema: ${doc.issues?.[0]?.message ?? doc.error}`);

      const locale = LOCALE_OF[idioma] ?? ((LOCALES as readonly string[]).includes(idioma) ? (idioma as (typeof LOCALES)[number]) : null);
      if (!locale) return fail(`Idioma não suportado: ${idioma}`);
      if (locale !== idioma) avisos.push(`Idioma ${idioma} gravado como ${locale} (o Studio ainda não tem ${idioma}).`);

      // Nasce vazio e o funil entra num salvamento com origem `importacao`: fica no histórico e dá para desfazer.
      let criado: Result<QuizRecord> | null = null;
      for (let i = 0; i < 3 && !criado?.success; i++) {
        criado = await deps.quizzes.create({ name: nomeLimpo, slug: slugOf(nomeLimpo), locale, currency: CURRENCY_OF[locale] ?? "USD" }, autor, createEmptyDocument());
        if (!criado.success && criado.error !== "Esse slug já está em uso") break;
      }
      if (!criado?.success) return fail(criado?.error ?? "Não foi possível criar o quiz");
      const quiz = criado.data;
      const salvo = await deps.quizzes.saveDraft(quiz.id, doc.data, quiz.draftRevision, { autor, origem: "importacao", resumo: `Importou ${mapa.etapas.length} telas de ${carregada.captura.origem}`.slice(0, 200) });
      if (!salvo.success) return fail(`O quiz foi criado vazio (${quiz.id}), mas o funil não entrou: ${salvo.error}`);
      await deps.capturas.marcarQuiz(carregada.id, quiz.id);
      return { success: true, data: { quizId: quiz.id, revisao: salvo.data.draftRevision, avisos, relatorio: mapa.relatorio } };
    },

    /** Telas escolhidas viram uma PROPOSTA no quiz existente (origem `importacao`); nada é aplicado direto. `aposEtapa` null = no fim. */
    async importarParaQuizExistente(capturaId: string, quizId: string, telasSelecionadas: readonly string[], aposEtapa: string | null, modoNavegacao: ModoNavegacao, idioma: string, autor: string): Promise<Result<ImportadoProposta>> {
      if (telasSelecionadas.length === 0) return fail("Escolha ao menos uma tela");
      const quiz = await deps.quizzes.findById(quizId);
      if (!quiz || quiz.status === "archived") return fail("Quiz não encontrado");
      const antes: QuizDocument = quiz.draftDocument;
      let posicao = antes.steps.length;
      if (aposEtapa !== null) {
        const i = antes.steps.findIndex((s) => s.id === aposEtapa);
        if (i < 0) return fail("A etapa escolhida não existe no quiz");
        posicao = i + 1;
      }
      const prep = await preparar(capturaId, idioma, { telas: telasSelecionadas }, modoNavegacao);
      if (!prep.success) return prep;
      const { carregada, mapa, avisos } = prep.data;
      if (antes.steps.length + mapa.etapas.length > 60) return fail(`O quiz teria ${antes.steps.length + mapa.etapas.length} etapas; o limite é 60`);

      // Só etapas entram; tema, navegação (settings) e ofertas do quiz ficam como estão.
      const raw = { ...antes, steps: [...antes.steps.slice(0, posicao), ...mapa.etapas, ...antes.steps.slice(posicao)] };
      const depois = parseDocument(raw);
      if (!depois.success) return fail(`As etapas importadas não passam no schema: ${depois.issues?.[0]?.message ?? depois.error}`);

      const proposta = await deps.propostas.criar({
        quizId,
        revisaoBase: quiz.draftRevision,
        autor,
        origem: "importacao",
        resumo: `Importar ${mapa.etapas.length} telas de ${carregada.captura.origem}`,
        antes,
        depois: depois.data,
      });
      if (!proposta.success) return fail(proposta.error);
      return { success: true, data: { propostaId: proposta.data.id, revisaoBase: quiz.draftRevision, itens: proposta.data.itens.length, avisos, relatorio: mapa.relatorio } };
    },
  };
}

export type ServicoImportacao = ReturnType<typeof createServicoImportacao>;
